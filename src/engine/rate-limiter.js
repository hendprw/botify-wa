/**
 * rate-limiter.js
 * ---------------
 * Anti-Ban Outbound Rate Limiter & Non-HoL Human-Like Pacer for WhatsApp sockets.
 *
 * Protects WhatsApp accounts from automated spam detection & 429 bans via:
 *   1. Global Token Bucket: limits sustained messages/minute across all chats
 *      while allowing small natural bursts.
 *   2. Non-Blocking Per-Chat Pacing + Randomized Jitter: Chat A's per-chat
 *      cooldown NEVER blocks Chat B's message waiting right behind it (no HoL blocking).
 *   3. Bounded Queue Backpressure: rejects excess outbound sends cleanly
 *      rather than growing memory unboundedly during raids.
 *   4. Circuit Breaker: automatically pauses after consecutive send failures.
 */

export class OutboundRateLimiter {
  /**
   * @param {{
   *   enabled?: boolean,
   *   globalPerMinute?: number,
   *   burst?: number,
   *   perChatMinDelayMs?: number,
   *   jitterMs?: number,
   *   maxQueueSize?: number,
   *   circuitBreakerErrors?: number,
   *   circuitBreakerCooldownMs?: number,
   * }} [opts]
   */
  constructor(opts = {}) {
    this.enabled = opts.enabled ?? true;
    this.globalPerMinute = Math.max(1, opts.globalPerMinute ?? 35);
    this.burst = Math.max(1, opts.burst ?? 6);
    this.perChatMinDelayMs = Math.max(0, opts.perChatMinDelayMs ?? 550);
    this.jitterMs = Math.max(0, opts.jitterMs ?? 350);
    this.maxQueueSize = Math.max(10, opts.maxQueueSize ?? 200);
    this.circuitBreakerErrors = Math.max(2, opts.circuitBreakerErrors ?? 5);
    this.circuitBreakerCooldownMs = Math.max(1000, opts.circuitBreakerCooldownMs ?? 15_000);

    this._tokens = this.burst;
    this._refillRatePerMs = this.globalPerMinute / 60_000;
    this._lastRefillAt = Date.now();

    /** @type {Map<string, number>} jid -> earliest timestamp allowed for next send */
    this._chatNextAt = new Map();

    /** @type {Array<{ jid: string, sendFn: Function, resolve: Function, reject: Function }>} */
    this._queue = [];
    this._draining = false;

    this._consecutiveErrors = 0;
    this._circuitOpenUntil = 0;

    this.stats = {
      sent: 0,
      delayed: 0,
      dropped: 0,
      breakerTrips: 0,
    };

    this._startPruneTimer();
  }

  _startPruneTimer() {
    if (this._pruneTimer) return;
    this._pruneTimer = setInterval(() => {
      const now = Date.now();
      for (const [jid, nextAt] of this._chatNextAt) {
        if (nextAt <= now) this._chatNextAt.delete(jid);
      }
    }, 60_000);
    if (this._pruneTimer.unref) this._pruneTimer.unref();
  }

  get queuedCount() {
    return this._queue.length;
  }

  /**
   * Schedule an outbound send operation for `jid`.
   * @template T
   * @param {string} jid
   * @param {() => Promise<T>} sendFn
   * @returns {Promise<T>}
   */
  schedule(jid, sendFn) {
    if (!this.enabled) {
      return sendFn();
    }

    if (this._queue.length >= this.maxQueueSize) {
      this.stats.dropped++;
      return Promise.reject(
        new Error(`Outbound rate limiter queue full (${this.maxQueueSize}) — message dropped for anti-ban safety`)
      );
    }

    // Re-arm prune timer if schedule() is called after a previous stop()/dispose()
    this._startPruneTimer();

    return new Promise((resolve, reject) => {
      this._queue.push({ jid: jid || "global", sendFn, resolve, reject });
      if (!this._draining) {
        this._drain();
      }
    });
  }

  _refillTokens(now) {
    const elapsed = Math.max(0, now - this._lastRefillAt);
    if (elapsed > 0) {
      this._tokens = Math.min(this.burst, this._tokens + elapsed * this._refillRatePerMs);
      this._lastRefillAt = now;
    }
  }

  /**
   * Pick the first item whose per-chat cooldown has expired (eliminates cross-chat HoL blocking).
   * If none are ready yet, returns the item with the earliest readiness timestamp.
   */
  _pickNextReadyIndex(now) {
    let bestIdx = 0;
    let earliestAt = Infinity;
    for (let i = 0; i < this._queue.length; i++) {
      const chatNext = this._chatNextAt.get(this._queue[i].jid) ?? 0;
      if (chatNext <= now) return i;
      if (chatNext < earliestAt) {
        earliestAt = chatNext;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  async _drain() {
    this._draining = true;
    try {
      while (this._queue.length > 0) {
        let chosenIdx = 0;

        while (this._queue.length > 0) {
          const now = Date.now();
          let globalWaitMs = 0;

          if (this._circuitOpenUntil > now) {
            globalWaitMs = Math.max(globalWaitMs, this._circuitOpenUntil - now);
          }

          this._refillTokens(now);
          if (this._tokens < 1) {
            const tokenWait = Math.ceil((1 - this._tokens) / this._refillRatePerMs);
            globalWaitMs = Math.max(globalWaitMs, tokenWait);
          }

          chosenIdx = this._pickNextReadyIndex(now);
          const item = this._queue[chosenIdx];
          const chatNext = this._chatNextAt.get(item.jid) ?? 0;
          const waitMs = Math.max(globalWaitMs, chatNext - now);

          if (waitMs <= 0) break;

          this.stats.delayed++;
          await new Promise((r) => setTimeout(r, waitMs));
        }

        if (this._queue.length === 0) break;

        const [item] = this._queue.splice(chosenIdx, 1);

        // Consume 1 token & stamp per-chat next slot with randomized jitter
        const sendTime = Date.now();
        this._refillTokens(sendTime);
        this._tokens = Math.max(0, this._tokens - 1);

        if (this.perChatMinDelayMs > 0 || this.jitterMs > 0) {
          const jitter = this.jitterMs > 0 ? Math.floor(Math.random() * this.jitterMs) : 0;
          this._chatNextAt.set(item.jid, sendTime + this.perChatMinDelayMs + jitter);
        }

        try {
          const result = await item.sendFn();
          this._consecutiveErrors = 0;
          this.stats.sent++;
          item.resolve(result);
        } catch (err) {
          this._consecutiveErrors++;
          if (this._consecutiveErrors >= this.circuitBreakerErrors) {
            this._circuitOpenUntil = Date.now() + this.circuitBreakerCooldownMs;
            this._consecutiveErrors = 0;
            this.stats.breakerTrips++;
          }
          item.reject(err);
        }
      }
    } finally {
      this._draining = false;
    }
  }

  dispose() {
    if (this._pruneTimer) {
      clearInterval(this._pruneTimer);
      this._pruneTimer = null;
    }
    while (this._queue.length > 0) {
      const item = this._queue.shift();
      item.reject(new Error("OutboundRateLimiter disposed"));
    }
    this._chatNextAt.clear();
  }
}
