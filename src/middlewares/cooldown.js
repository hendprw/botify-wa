/**
 * cooldown middleware
 * -------------------
 * Enforces a per-user, per-command cooldown.
 *
 * Optimizations & Hardening:
 * 1. Canonical Command Identity:
 *    - Keys by canonical command/subcommand (`parent:sub` or `name`), preventing
 *      cooldown bypasses via aliases (`!p` vs `!ping`) and avoiding collisions
 *      between sibling subcommands (`!admin ban` vs `!admin kick`).
 * 2. Sharded Two-Tier Map (Zero String Concatenation on sender lookup):
 *    - `Map<canonicalCmd, Map<sender, expiry>>` with bounded `maxEntries` per shard.
 * 3. MISD Synchronous Fast-Path + Clean `.dispose()`.
 */

/**
 * @param {{
 *   defaultCooldown?: number,   // ms; 0 = disabled (default)
 *   message?: string | ((ctx, remainingMs: number) => string),
 *   sweepIntervalMs?: number,   // how often to prune expired entries (default: 300_000)
 *   maxEntriesPerCommand?: number,
 *   emitEvent?: (ctx, remainingMs: number) => void,
 * }} [opts]
 * @returns {((ctx: import('../Context.js').Context) => Promise<false | void> | false | void) & { dispose: () => void }}
 */
export function cooldown(opts = {}) {
  const defaultMs = opts.defaultCooldown ?? 0;
  const sweepMs = opts.sweepIntervalMs ?? 300_000;
  const maxEntriesPerCommand = opts.maxEntriesPerCommand ?? 10_000;
  const emitEvent = opts.emitEvent ?? (() => {});

  /** @type {Map<string, Map<string, number>>} canonicalCmd → (sender → expiry) */
  const store = new Map();
  /** Throttle warning replies to max 1 per sender per cooldown window (anti-amplification) */
  const warned = new Map();

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [cmd, senderMap] of store) {
      for (const [sender, expiry] of senderMap) {
        if (expiry <= now) senderMap.delete(sender);
      }
      if (senderMap.size === 0) store.delete(cmd);
    }
    for (const [wKey, exp] of warned) {
      if (exp <= now) warned.delete(wKey);
    }
  }, sweepMs);

  if (sweepTimer.unref) sweepTimer.unref();

  const middleware = (ctx) => {
    if (!ctx.command) return;

    const entry = ctx._commandEntry;
    const commandMs = entry?.cooldown ?? 0;
    const ms = commandMs > 0 ? commandMs : defaultMs;
    if (ms <= 0) return;

    // Canonical identity prevents alias bypass and separates sibling subcommands
    const cmdKey = entry?.parent
      ? `${entry.parent.name}:${entry.name}`
      : (entry?.name ?? ctx.command);
    const sender = ctx.sender;

    let senderMap = store.get(cmdKey);
    if (!senderMap) {
      senderMap = new Map();
      store.set(cmdKey, senderMap);
    }

    const expiry = senderMap.get(sender) ?? 0;
    const now = Date.now();

    if (now < expiry) {
      const remainingMs = expiry - now;
      emitEvent(ctx, remainingMs);

      if (opts.message) {
        const warnKey = `${cmdKey}:${sender}`;
        if ((warned.get(warnKey) ?? 0) < expiry) {
          warned.set(warnKey, expiry);
          const text =
            typeof opts.message === "function"
              ? opts.message(ctx, remainingMs)
              : opts.message;
          return (async () => {
            await ctx.reply(text);
            return false;
          })();
        }
      }

      return false; // synchronous stop
    }

    if (senderMap.size >= maxEntriesPerCommand && !senderMap.has(sender)) {
      const firstKey = senderMap.keys().next().value;
      if (firstKey !== undefined) senderMap.delete(firstKey);
    }

    senderMap.set(sender, now + ms);
  };

  middleware.dispose = () => {
    clearInterval(sweepTimer);
    store.clear();
    warned.clear();
  };

  return middleware;
}
