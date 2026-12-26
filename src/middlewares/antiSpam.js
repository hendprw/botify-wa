/**
 * antiSpam middleware
 * -------------------
 * Global rate limiter: limits how many commands a single sender can trigger
 * within a rolling time window, regardless of which command they used.
 *
 * Optimizations & Anti-Ban Hardening:
 * 1. Primitive-Packed Integer Buckets (Zero Object Allocation):
 *    - Encodes (windowStartSeconds * 65536) + count into a single primitive number.
 * 2. Correct Window Reset:
 *    - Properly resets windowStartSeconds to nowSec when the rolling window expires.
 * 3. Anti-Amplification Reply Guard:
 *    - Sends the warning reply ONLY ONCE per window (`count === maxMessages + 1`)
 *      and silently drops subsequent spam so spammers cannot force the bot into
 *      an outbound reply flood ban.
 * 4. Bounded Capacity & Clean Dispose:
 *    - Caps tracked senders (`maxEntries`) and exposes `.dispose()` to clear timer.
 */

/**
 * @param {{
 *   windowMs?:    number,  // rolling window size in ms (default: 5000)
 *   maxMessages?: number,  // max commands per sender per window (default: 5)
 *   message?: string | ((ctx) => string),
 *   sweepIntervalMs?: number,  // cleanup interval (default: 60_000)
 *   maxEntries?: number,       // maximum tracked senders (default: 10_000)
 * }} [opts]
 * @returns {((ctx: import('../Context.js').Context) => false | void) & { dispose: () => void }}
 */
export function antiSpam(opts = {}) {
  const windowMs = opts.windowMs ?? 5_000;
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const maxMessages = opts.maxMessages ?? 5;
  const sweepMs = opts.sweepIntervalMs ?? 60_000;
  const maxEntries = opts.maxEntries ?? 10_000;

  const defaultMsg = `🚫 Slow down! You're sending commands too fast.`;

  /** @type {Map<string, number>} sender JID → packed ((startSec * 65536) + count) */
  const buckets = new Map();

  const sweepTimer = setInterval(() => {
    const cutoffSec = ((Date.now() / 1000) | 0) - windowSec;
    for (const [k, packed] of buckets) {
      const startSec = (packed / 65536) | 0;
      if (startSec < cutoffSec) buckets.delete(k);
    }
  }, sweepMs);

  if (sweepTimer.unref) sweepTimer.unref();

  const middleware = (ctx) => {
    if (!ctx.command) return;

    const nowSec = (Date.now() / 1000) | 0;
    const key = ctx.sender;
    const packed = buckets.get(key);

    let count = 1;
    let startSec = nowSec;

    if (packed !== undefined) {
      const prevStartSec = (packed / 65536) | 0;
      const prevCount = packed & 0xffff;

      if (nowSec - prevStartSec < windowSec) {
        startSec = prevStartSec;
        count = Math.min(0xffff, prevCount + 1);
      }
      // Else: window expired — startSec stays nowSec and count resets to 1
    }

    if (buckets.size >= maxEntries && !buckets.has(key)) {
      const firstKey = buckets.keys().next().value;
      if (firstKey !== undefined) buckets.delete(firstKey);
    }

    buckets.set(key, startSec * 65536 + (count & 0xffff));

    if (count > maxMessages) {
      // Only send warning reply ONCE per window to prevent outbound spam amplification
      if (count === maxMessages + 1) {
        const text =
          typeof opts.message === "function"
            ? opts.message(ctx)
            : (opts.message ?? defaultMsg);
        ctx.reply(text).catch(() => {});
      }
      return false;
    }
  };

  middleware.dispose = () => {
    clearInterval(sweepTimer);
    buckets.clear();
  };

  return middleware;
}
