import { DisconnectReason } from "../../vendor/core/lib/index.js";

/**
 * Fatal DisconnectReasons where automatic reconnection MUST NOT run —
 * hammering login on these states either causes infinite dual-session
 * kick loops (440) or escalates account restrictions into permanent bans (403).
 */
const NON_RECOVERABLE_REASONS = new Set([
  DisconnectReason.loggedOut,           // 401 — session logged out
  DisconnectReason.forbidden,           // 403 — account restricted / banned
  DisconnectReason.multideviceMismatch, // 411 — protocol mismatch
  DisconnectReason.connectionReplaced,  // 440 — another session took over
  DisconnectReason.badSession,          // 500 — corrupted local auth state
]);

/**
 * reconnect
 * ---------
 * Safe, jittered exponential-backoff auto-reconnect on top of `connection.js`.
 *  - Never reconnects when `this._stopping` is true (intentional stop)
 *  - Never reconnects on fatal reasons (401/403/411/440/500)
 *  - Fast-restarts (~350ms) on 515 (`restartRequired`, normal after QR link)
 *  - Adds randomized jitter & caps total retry attempts (`maxReconnectAttempts`)
 */
export const reconnectMethods = {
  /**
   * Handle a `connection === "close"` update: emit "disconnect" and, if
   * recoverable, schedule a jittered reconnect attempt.
   * @param {import('../../vendor/core/lib/index.js').BaileysEventMap['connection.update']['lastDisconnect']} lastDisconnect
   */
  _handleDisconnect(lastDisconnect) {
    if (this._stopping) return;

    const statusCode = lastDisconnect?.error?.output?.statusCode;
    const isFatal = NON_RECOVERABLE_REASONS.has(statusCode);
    const maxAttempts = this.options.maxReconnectAttempts ?? 12;
    const exceededMax = this._reconnectAttempts >= maxAttempts;

    if (isFatal || exceededMax) {
      const reason = isFatal
        ? `fatal disconnect (${statusCode})`
        : `max reconnect attempts reached (${maxAttempts})`;
      this._recordLog("error", `Not reconnecting: ${reason}`);
      this._emit("disconnect", {
        statusCode,
        willReconnect: false,
        reason,
      });
      return;
    }

    // 515 restartRequired is standard right after pairing — reconnect quickly without backoff penalty
    const isRestartRequired = statusCode === DisconnectReason.restartRequired;
    const delay = isRestartRequired ? 350 : this._nextReconnectDelay();

    this._setStatus("reconnecting");
    this._emit("disconnect", {
      statusCode,
      willReconnect: true,
      reconnectDelayMs: delay,
      attempt: this._reconnectAttempts,
    });

    this._reconnectTimer = setTimeout(() => {
      if (this._stopping) return;
      this.start().catch((err) => {
        this._handleError(err, null);
        this._handleDisconnect({ error: err });
      });
    }, delay);
  },

  /**
   * Computes the next jittered exponential backoff delay (±25% jitter) and
   * increments the attempt counter.
   * @returns {number} delay in ms
   */
  _nextReconnectDelay() {
    const raw = Math.min(
      this.options.reconnectBaseDelay * 2 ** this._reconnectAttempts,
      this.options.reconnectMaxDelay
    );
    const jittered = Math.round(raw * (0.75 + Math.random() * 0.5));
    this._reconnectAttempts++;
    return Math.min(jittered, this.options.reconnectMaxDelay);
  },

  /** Clears any pending reconnect timer. Safe to call when none is set. */
  _clearReconnectTimer() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
  },
};
