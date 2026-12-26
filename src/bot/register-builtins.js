import { logger }     from "../middlewares/logger.js";
import { cooldown }   from "../middlewares/cooldown.js";
import { permission } from "../middlewares/permission.js";
import { antiSpam }   from "../middlewares/antiSpam.js";

/**
 * register-builtins
 * -----------------
 * Registers Botify's built-in middlewares onto `this.plugins`, in the
 * order the framework guarantees:
 *
 *   1. logger      — non-blocking fire-and-forget log (skipped when disabled)
 *   2. antiSpam    — global rate limit before any per-command check
 *   3. permission  — owner / admin gate
 *   4. cooldown    — per-user per-command throttle
 *   (user middlewares added via bot.use() run after all of the above)
 */
export const registerBuiltinsMethods = {
  _registerBuiltinMiddlewares() {
    if (this.options.logger.enabled !== false) {
      const defaultLogFn = (line) => {
        if (this.cli?._active || this.dashboard) {
          this._recordLog("cmd", line);
        } else {
          console.log(line);
        }
      };

      this.plugins.use(
        logger({
          enabled: true,
          showPn:  this.options.logger.showPn,
          logFn:   this.options.logger.logFn ?? defaultLogFn,
          format:  this.options.logger.format,
        })
      );
    }

    if (this.options.antiSpam.enabled) {
      const antiSpamMw = antiSpam({
        windowMs:    this.options.antiSpam.windowMs,
        maxMessages: this.options.antiSpam.maxMessages,
        message:     this.options.antiSpam.message,
      });
      if (antiSpamMw.dispose) this._disposers?.push(antiSpamMw.dispose);
      this.plugins.use(antiSpamMw);
    }

    this.plugins.use(
      permission({
        ownerMessage: this.options.permissionMessages.owner,
        adminMessage: this.options.permissionMessages.admin,
        emitEvent: (ctx, reason) => this._emit("noPermission", ctx, reason),
      })
    );

    const cooldownMw = cooldown({
      defaultCooldown: this.options.defaultCooldown,
      message:         this.options.cooldownMessage,
      emitEvent: (ctx, remainingMs) => this._emit("cooldown", ctx, remainingMs),
    });
    if (cooldownMw.dispose) this._disposers?.push(cooldownMw.dispose);
    this.plugins.use(cooldownMw);
  },
};
