/**
 * permission middleware
 * ---------------------
 * Enforces owner-only and group-admin-only gates for commands that declare
 * `{ owner: true }` or `{ admin: true }` in their options.
 *
 * Optimizations Applied:
 * 1. Synchronous Fast-Path:
 *    - Commands without owner/admin requirements return synchronously.
 *    - Owner check is evaluated synchronously using ctx.isOwner.
 *    - Async evaluation is deferred solely for group admin lookups.
 */

/**
 * @param {{
 *   ownerMessage?: string | ((ctx) => string),
 *   adminMessage?:  string | ((ctx) => string),
 *   emitEvent?: (ctx, reason: "owner" | "admin") => void,
 * }} [opts]
 * @returns {(ctx: import('../Context.js').Context) => Promise<false | void> | false | void}
 */
export function permission(opts = {}) {
  const emitEvent = opts.emitEvent ?? (() => {});

  const ownerMsg =
    opts.ownerMessage ?? "🚫 This command is owner-only.";
  const adminMsg =
    opts.adminMessage ?? "🚫 This command is for group admins only.";

  // Anti-amplification: throttle denied-permission replies per sender (max 1 per 5s)
  const denyThrottle = new Map();
  const canReplyDeny = (sender) => {
    const now = Date.now();
    if (denyThrottle.size > 2000) {
      for (const [k, exp] of denyThrottle) {
        if (exp <= now) denyThrottle.delete(k);
      }
    }
    if ((denyThrottle.get(sender) ?? 0) > now) return false;
    denyThrottle.set(sender, now + 5_000);
    return true;
  };

  return (ctx) => {
    if (!ctx.command) return;

    const entry = ctx._commandEntry;
    if (!entry) return;

    // Fast path: no permissions required
    if (!entry.owner && !entry.admin) return;

    // ── owner gate (synchronous check) ──────────────────────────────────────
    if (entry.owner && !ctx.isOwner) {
      emitEvent(ctx, "owner");
      if (!canReplyDeny(ctx.sender)) return false;
      const text =
        typeof ownerMsg === "function" ? ownerMsg(ctx) : ownerMsg;
      return (async () => {
        await ctx.reply(text);
        return false;
      })();
    }

    // ── admin gate (async check) ───────────────────────────────────────────
    if (entry.admin) {
      return (async () => {
        const isAdmin = await ctx.isGroupAdmin();
        if (!isAdmin) {
          emitEvent(ctx, "admin");
          if (!canReplyDeny(ctx.sender)) return false;
          const text =
            typeof adminMsg === "function" ? adminMsg(ctx) : adminMsg;
          await ctx.reply(text);
          return false;
        }
      })();
    }
  };
}
