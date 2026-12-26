/**
 * logger middleware
 * ------------------
 * Non-blocking command logger with monomorphic formatting.
 *
 * Optimizations Applied:
 * - Fire-and-forget async formatting: NEVER blocks command execution latency
 *   waiting on cold `groupMetadata()` network round-trips, AND preserves the
 *   zero-Promise synchronous fast-path of the MISD middleware pipeline.
 * - Reuses pre-extracted `ctx.senderNumber` directly.
 */

/**
 * @param {{
 *   enabled?: boolean,
 *   logFn?:   (line: string) => void,
 *   showPn?:  boolean,
 *   format?:  (ctx: import('../Context.js').Context) => string | Promise<string>
 * }} [opts]
 * @returns {(ctx: import('../Context.js').Context) => void}
 */
export function logger(opts = {}) {
  if (opts.enabled === false) return () => {};

  const logFn = opts.logFn ?? console.log;
  const showPn = opts.showPn ?? true;
  const format = opts.format ?? ((ctx) => defaultFormat(ctx, showPn));

  // Synchronous return keeps the pipeline fast-path zero-Promise
  return (ctx) => {
    if (!ctx.command) return;
    try {
      const formatted = format(ctx);
      if (formatted !== undefined && typeof formatted?.then === "function") {
        formatted.then((line) => { if (line) logFn(line); }).catch(() => {});
      } else if (formatted) {
        logFn(formatted);
      }
    } catch {
      // Never allow logger formatting errors to break command dispatch
    }
  };
}

async function defaultFormat(ctx, showPn) {
  const chat = await ctx.describeChat();
  const senderLabel = showPn
    ? `${ctx.sender}, pn: ${ctx.senderPn ? ctx.senderNumber : "unknown"}`
    : ctx.sender;

  const argsStr = ctx.args.length > 0 ? ` ${ctx.args.join(" ")}` : "";
  return `[cmd] ${ctx.pushName} (${senderLabel}) via ${chat} -> ${ctx.botConfig.prefix}${ctx.command}${argsStr}`;
}
