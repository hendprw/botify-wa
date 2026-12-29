import makeWASocket, {
  Browsers,
  isJidBroadcast,
  isJidStatusBroadcast,
  makeCacheableSignalKeyStore,
  useMultiFileAuthState,
} from "../../vendor/core/lib/index.js";
import qrcode from "qrcode-terminal";
import pino from "pino";
import { BotifyCLI } from "../ui/cli.js";
import { WebDashboard } from "../ui/dashboard.js";

/**
 * Create a pino logger that cleanly routes Baileys logs into Botify's CLI &
 * Web Dashboard without printing raw JSON over the interactive `✦ botify ❯` prompt.
 */
function createSafePinoLogger(bot) {
  const level = bot.options.logLevel ?? "error";
  if (!bot.options.cli?.enabled && !bot.options.dashboard?.enabled) {
    return pino({ level });
  }

  const stream = {
    write(chunk) {
      try {
        const parsed = JSON.parse(chunk);
        const msg = parsed.msg || parsed.err?.message || "";
        if (!msg) return;

        // Suppress expected retryable signal session/transaction noise from flooding CLI
        if (
          msg === "transaction failed, rolling back" ||
          (msg === "failed to decrypt message" &&
            typeof parsed.err?.message === "string" &&
            parsed.err.message.includes("No session"))
        ) {
          return;
        }

        const pinoLvl = parsed.level ?? 30;
        const uiLevel =
          pinoLvl >= 50 ? "error" : pinoLvl >= 40 ? "warn" : "info";
        const detail =
          parsed.err?.message && !msg.includes(parsed.err.message)
            ? `${msg} (${parsed.err.message})`
            : msg;
        bot._recordLog(uiLevel, `[wa] ${detail}`);
      } catch {
        const text = String(chunk).trim();
        if (text) bot._recordLog("info", `[wa] ${text}`);
      }
    },
  };

  return pino({ level }, stream);
}

/**
 * connection
 * ----------
 * Owns the hardened WhatsApp socket lifecycle:
 *  - Cached signal key store (prevents disk contention & Bad MAC storms)
 *  - Persistent LRU caches for group metadata, retries, media & devices
 *  - Anti-ban defaults (no newsletter auto-follow, no full history sync,
 *    ignore status@broadcast, no permanent online flapping)
 *  - Outbound rate-limited sendMessage wrapper + sent-message retry cache
 *  - Safe Pino log routing into Gemini CLI + Web Dashboard
 */
export const connectionMethods = {
  /** Boot the bot: start UI/dashboard if enabled, load session, connect socket. */
  async start() {
    if (this._starting) return this.sock;
    this._starting = true;
    this._stopping = false;
    this._clearReconnectTimer();
    this._startedAt = this._startedAt || Date.now();

    try {
      // 1. Start Web Dashboard GUI if enabled (before CLI splash so URL shows in card)
      if (this.options.dashboard?.enabled && !this.dashboard) {
        this.dashboard = new WebDashboard(this, {
          port: this.options.dashboard.port,
          host: this.options.dashboard.host,
          token: this.options.dashboard.token,
        });
        await this.dashboard.start();
      }

      // 2. Start Gemini-style CLI interface if enabled
      if (this.options.cli?.enabled && !this.cli) {
        this.cli = new BotifyCLI(this, {
          interactive: this.options.cli.interactive,
          clearOnStart: this.options.cli.clearOnStart,
        });
        this.cli.start();
      }

      // 3. Clean up any prior socket listeners before creating a fresh socket
      if (this.sock) {
        try {
          this.sock.ev?.removeAllListeners?.("creds.update");
          this.sock.ev?.removeAllListeners?.("connection.update");
          this.sock.ev?.removeAllListeners?.("messages.upsert");
          this.sock.ev?.removeAllListeners?.("group-participants.update");
          this.sock.ev?.removeAllListeners?.("groups.update");
          this.sock.ev?.removeAllListeners?.("groups.upsert");
          this.sock.end?.(undefined);
        } catch {
          // ignore cleanup errors on stale socket
        }
        this.sock = null;
      }

      this._setStatus("connecting");
      this._recordLog("info", "Connecting to WhatsApp...");

      const { state, saveCreds } = await useMultiFileAuthState(
        this.options.sessionPath
      );

      const logger_ =
        this.options.socketConfig.logger ?? createSafePinoLogger(this);

      const sock = makeWASocket({
        browser: Browsers.appropriate("Chrome"),
        syncFullHistory: false,
        markOnlineOnConnect: false,
        shouldIgnoreJid: (jid) =>
          isJidStatusBroadcast(jid) || isJidBroadcast(jid),
        cachedGroupMetadata: async (jid) => {
          if (!this.sock) return this._groupCache.get(jid);
          return this._groupCache.getOrFetch(jid, () =>
            this.sock.groupMetadata(jid)
          );
        },
        msgRetryCounterCache: this._msgRetryCache,
        mediaCache: this._mediaCache,
        userDevicesCache: this._userDevicesCache,
        getMessage: async (key) =>
          key?.id ? this._sentMessageCache.get(key.id) : undefined,
        ...this.options.socketConfig,
        auth: {
          creds: state.creds,
          keys: makeCacheableSignalKeyStore(state.keys, logger_),
        },
        logger: logger_,
      });

      // Wrap outbound sendMessage with anti-ban rate limiter + sent message store
      const rawSendMessage = sock.sendMessage.bind(sock);
      sock.sendMessage = async (jid, content, options = {}) => {
        const sent = await this._rateLimiter.schedule(jid, () =>
          rawSendMessage(jid, content, options)
        );
        if (sent?.key?.id && sent?.message) {
          this._sentMessageCache.set(sent.key.id, sent.message);
        }
        return sent;
      };

      this.sock = sock;

      // Attach shared LRU group cache + live invalidation listeners
      if (this._groupCache) {
        this.sock._groupCache = this._groupCache;
        this.sock.ev.on("group-participants.update", (update) => {
          if (update?.id) this._groupCache.delete(update.id);
        });
        this.sock.ev.on("groups.update", (updates) => {
          if (Array.isArray(updates)) {
            for (let i = 0; i < updates.length; i++) {
              if (updates[i]?.id) this._groupCache.delete(updates[i].id);
            }
          }
        });
        this.sock.ev.on("groups.upsert", (groups) => {
          if (Array.isArray(groups)) {
            for (let i = 0; i < groups.length; i++) {
              const g = groups[i];
              if (g?.id) this._groupCache.set(g.id, g);
            }
          }
        });
      }

      this.sock.ev.on("creds.update", () => {
        Promise.resolve(saveCreds()).catch((err) =>
          this._handleError(err, null)
        );
      });
      this.sock.ev.on("connection.update", (update) =>
        this._handleConnectionUpdate(update)
      );
      this.sock.ev.on("messages.upsert", (payload) =>
        this._handleMessagesUpsert(payload)
      );

      return this.sock;
    } finally {
      this._starting = false;
    }
  },

  /** Gracefully close the socket, timers, CLI prompt, and Web Dashboard. */
  async stop(opts = {}) {
    this._stopping = true;
    this._clearReconnectTimer();
    this._lastQr = null;
    this._setStatus("stopped");

    if (this.sock) {
      try {
        this.sock.ev?.removeAllListeners?.("connection.update");
        this.sock.ev?.removeAllListeners?.("messages.upsert");
        await this.sock.end?.(undefined);
      } catch {
        // ignore close error
      }
      this.sock = null;
    }

    if (!opts.keepDashboard && !opts.keepCli) {
      this._rateLimiter?.dispose?.();
      for (const dispose of this._disposers || []) {
        try {
          dispose();
        } catch {
          // ignore
        }
      }
    }

    if (!opts.keepDashboard && this.dashboard) {
      await this.dashboard.stop();
      this.dashboard = null;
    }
    if (!opts.keepCli && this.cli) {
      this.cli.stop();
      this.cli = null;
    }
  },

  /**
   * Handle a `connection.update` event: show/emit QR codes, mark the bot
   * "ready" on open, and hand off to `reconnect.js` on close.
   * @param {import('../../vendor/core/lib/index.js').BaileysEventMap['connection.update']} update
   */
  _handleConnectionUpdate(update) {
    if (this._stopping) return;

    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      this._lastQr = qr;
      this._setStatus("qr");
      this._recordLog("event", "QR code received — waiting for WhatsApp scan", {
        printToCli: !this.options.printQR,
      });
      if (this.options.printQR) {
        if (this.cli?._active) {
          this.cli.printQR(qr);
        } else {
          qrcode.generate(qr, { small: true });
          console.log("Scan the QR code above with WhatsApp (Linked Devices).");
        }
      }
      this._emit("qr", qr);
    }

    if (connection === "open") {
      this._reconnectAttempts = 0;
      this._lastQr = null;
      this._connectedAtSec = Math.floor(Date.now() / 1000);
      // Drop potentially stale group metadata accumulated prior to reconnect
      this._groupCache?.clear();
      this._setStatus("online");
      const label = this.sock?.user?.name
        ? `${this.sock.user.name} (${this.sock.user.id})`
        : (this.sock?.user?.id || "WhatsApp");
      this._recordLog("success", `Connected as ${label}`);
      this._emit("ready", this.sock);
    }

    if (connection === "close") {
      this._lastQr = null;
      this._setStatus("offline");
      this._recordLog("warn", "WhatsApp connection closed");
      this._handleDisconnect(lastDisconnect);
    }
  },
};
