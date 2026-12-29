import { PluginManager }         from "./PluginManager.js";
import { loadConfig, mergeConfig } from "./config/index.js";
import { PartitionQueue, FastLRUCache, OutboundRateLimiter } from "./engine/index.js";
import {
  registerBuiltinsMethods,
  connectionMethods,
  dispatchMethods,
  reconnectMethods,
} from "./bot/index.js";

/**
 * Bot
 * ---
 * The main class of the Botify framework. Handles:
 *  - config.bt loading + merging with programmatic options (code wins)
 *  - auth/session (via multi-file auth state)
 *  - connection lifecycle + auto-reconnect (with exponential backoff)
 *  - built-in middlewares: logger, permission, cooldown, antiSpam
 *    (auto-registered in the correct order; user middlewares run after)
 *  - command routing through PluginManager
 *  - a small event API on top of the underlying WhatsApp connection
 *  - centralized error handling for command/middleware failures
 *
 * Everything low-level (encryption, sockets, WA protocol) lives in
 * vendor/core — Botify only adds structure on top.
 *
 * This class itself only owns construction + the public API + the small
 * `_emit`/`_handleError` glue shared by every mixin below — the actual
 * connection lifecycle, message dispatch, built-in middleware setup, and
 * reconnect backoff are organized by concern into `./bot/*.js` and mixed
 * onto the prototype below. See `./bot/index.js` for the full map of
 * which file owns which methods.
 */
export class Bot {
  /**
   * @param {{
   *   sessionPath?:    string,
   *   prefix?:         string,
   *   logLevel?:       "trace"|"debug"|"info"|"warn"|"error"|"fatal"|"silent",
   *   printQR?:        boolean,
   *   socketConfig?:   object,
   *   owners?:         string[],
   *
   *   defaultCooldown?: number,    // ms; applied when command omits cooldown
   *   cooldownMessage?: string | ((ctx, remainingMs) => string),
   *
   *   antiSpam?: {
   *     enabled?:     boolean,
   *     windowMs?:    number,
   *     maxMessages?: number,
   *     message?:     string | ((ctx) => string),
   *   },
   *
   *   permissionMessages?: {
   *     owner?: string | ((ctx) => string),
   *     admin?: string | ((ctx) => string),
   *   },
   *
   *   logger?: {
   *     enabled?: boolean,
   *     showPn?:  boolean,
   *     logFn?:   (line: string) => void,
   *     format?:  (ctx) => string | Promise<string>,
   *   },
   *
   *   reconnectBaseDelay?: number,  // ms, default 1000
   *   reconnectMaxDelay?:  number,  // ms, default 30000
   *
   *   configDir?: string,  // directory to look for config.bt (default: cwd)
   * }} [options]
   */
  constructor(options = {}) {
    // ── 1. Load config.bt then merge (code options override file) ────────────
    const fileConfig = loadConfig(options.configDir);
    const cfg = mergeConfig(fileConfig, options);

    this.options = {
      sessionPath:    cfg.sessionPath    ?? "./session",
      prefix:         cfg.prefix         ?? "!",
      printQR:        cfg.printQR        ?? true,
      logLevel:       cfg.logLevel       ?? "error",
      socketConfig:   cfg.socketConfig   ?? {},
      owners:         cfg.owners         ?? [],

      defaultCooldown:  cfg.defaultCooldown  ?? 0,
      cooldownMessage:  cfg.cooldownMessage,

      antiSpam: {
        enabled:     cfg.antiSpam?.enabled     ?? false,
        windowMs:    cfg.antiSpam?.windowMs    ?? 5_000,
        maxMessages: cfg.antiSpam?.maxMessages ?? 5,
        message:     cfg.antiSpam?.message,
      },

      permissionMessages: {
        owner: cfg.permissionMessages?.owner,
        admin: cfg.permissionMessages?.admin,
      },

      logger: {
        enabled: cfg.logger?.enabled ?? true,
        showPn:  cfg.logger?.showPn  ?? true,
        logFn:   cfg.logger?.logFn,
        format:  cfg.logger?.format,
      },

      reconnectBaseDelay:   cfg.reconnectBaseDelay   ?? 1_000,
      reconnectMaxDelay:    cfg.reconnectMaxDelay    ?? 30_000,
      maxReconnectAttempts: cfg.maxReconnectAttempts ?? 12,
      concurrency:          cfg.concurrency          ?? 16,
      ignoreOldMessages:    cfg.ignoreOldMessages    ?? true,
      maxMessageAgeSec:     cfg.maxMessageAgeSec     ?? 60,
      ignoreFromMe:         cfg.ignoreFromMe         ?? false,

      rateLimit: {
        enabled:           cfg.rateLimit?.enabled           ?? true,
        globalPerMinute:   cfg.rateLimit?.globalPerMinute   ?? 35,
        burst:             cfg.rateLimit?.burst             ?? 6,
        perChatMinDelayMs: cfg.rateLimit?.perChatMinDelayMs ?? 550,
        jitterMs:          cfg.rateLimit?.jitterMs          ?? 350,
        maxQueueSize:      cfg.rateLimit?.maxQueueSize      ?? 200,
      },

      cli: {
        enabled:      cfg.cli?.enabled      ?? true,
        interactive:  cfg.cli?.interactive  ?? Boolean(process.stdin.isTTY),
        clearOnStart: cfg.cli?.clearOnStart ?? false,
      },

      dashboard: {
        enabled: cfg.dashboard?.enabled ?? false,
        port:    cfg.dashboard?.port    ?? 3000,
        host:    cfg.dashboard?.host    ?? "127.0.0.1",
        token:   cfg.dashboard?.token,
      },
    };

    this.plugins = new PluginManager();
    this.sock    = null;

    /** @type {import('./ui/cli.js').BotifyCLI | null} */
    this.cli = null;
    /** @type {import('./ui/dashboard.js').WebDashboard | null} */
    this.dashboard = null;

    /** Live status & telemetry state shared by CLI and Web Dashboard */
    this._status       = "offline";
    this._lastQr       = null;
    this._startedAt    = Date.now();
    this._connectedAtSec = 0;
    this._stopping     = false;
    this._starting     = false;
    this._stats        = {
      messagesReceived: 0,
      commandsExecuted: 0,
      errors:           0,
    };
    /** @type {Array<{ time: string, level: string, message: string }>} */
    this._logs = [];

    /** @type {Map<string, Function[]>} */
    this._listeners    = new Map();
    /** @type {Function[]} */
    this._errorHandlers = [];
    /** @type {Function[]} */
    this._disposers = [];
    this._reconnectAttempts = 0;
    this._reconnectTimer    = null;

    /** O(1) owner lookup set */
    this._ownersSet = new Set(this.options.owners);

    /** MIMD concurrent partition queue for bounded data-parallel chat execution */
    this._partitionQueue = new PartitionQueue({ maxConcurrency: this.options.concurrency });
    /** Anti-ban outbound token-bucket + per-chat pacing rate limiter */
    this._rateLimiter = new OutboundRateLimiter(this.options.rateLimit);

    /** Persistent bounded caches surviving socket reconnects */
    this._groupCache       = new FastLRUCache({ maxSize: 1000, defaultTtlMs: 300_000 });
    this._msgRetryCache    = new FastLRUCache({ maxSize: 4000, defaultTtlMs: 3_600_000 });
    this._mediaCache       = new FastLRUCache({ maxSize: 500,  defaultTtlMs: 1_800_000 });
    this._userDevicesCache = new FastLRUCache({ maxSize: 2000, defaultTtlMs: 300_000 });
    this._sentMessageCache = new FastLRUCache({ maxSize: 500,  defaultTtlMs: 600_000 });
    this._seenMessageIds   = new FastLRUCache({ maxSize: 2500, defaultTtlMs: 300_000 });

    // ── 2. Register built-in middlewares in the correct order ────────────────
    // (logger → antiSpam → permission → cooldown; see ./bot/register-builtins.js)
    this._registerBuiltinMiddlewares();
  }

  // ── Public API ─────────────────────────────────────────────────────────────

  /**
   * Register a command. Shortcut for bot.plugins.command(...).
   *
   * Returns a `CommandBuilder`, not the `Bot` instance — chain `.sub()` on
   * it to add nested sub-commands (`!admin ban`, `!admin kick`):
   *
   *   bot.command("admin", adminHandler, { admin: true })
   *     .sub("ban",  banHandler)
   *     .sub("kick", kickHandler);
   *
   * Sub-commands inherit `owner`/`admin`/`cooldown` from the parent unless
   * they override it themselves. `opts.category` groups commands for the
   * built-in `!menu` template (e.g. `{ category: "Media" }`).
   *
   * Note: this used to return `this` (the `Bot`) for `.command().command()`
   * chaining — call `bot.command()` again as a separate statement instead
   * (every built-in template already does it this way).
   * @returns {import('./PluginManager.js').CommandBuilder}
   */
  command(name, handler, opts) {
    return this.plugins.command(name, handler, opts);
  }

  /**
   * Register a user middleware.
   * Runs AFTER all built-in middlewares (logger → antiSpam → permission → cooldown).
   */
  use(fn) {
    this.plugins.use(fn);
    return this;
  }

  /**
   * Listen to a Botify-level event:
   *   "ready", "message", "disconnect", "unknownCommand",
   *   "cooldown", "noPermission", "qr"
   * Raw core connection events are still available via bot.sock.ev.
   */
  on(event, handler) {
    if (!this._listeners.has(event)) this._listeners.set(event, []);
    this._listeners.get(event).push(handler);
    return this;
  }

  /** Remove a previously registered event listener. */
  off(event, handler) {
    const list = this._listeners.get(event);
    if (!list) return this;
    const idx = list.indexOf(handler);
    if (idx !== -1) list.splice(idx, 1);
    return this;
  }

  /** Public structured log helper (routes to Gemini CLI + Web Dashboard cleanly). */
  log(level, message, opts) {
    return this._recordLog(level, message, opts);
  }

  /**
   * Register a global error handler. Called whenever a command handler or
   * middleware throws. Multiple handlers can be registered; all run.
   * If none are registered, errors are logged to console.
   * @param {(error: unknown, ctx: import('./Context.js').Context) => any} fn
   */
  onError(fn) {
    this._errorHandlers.push(fn);
    return this;
  }

  // ── Telemetry & UI helpers ────────────────────────────────────────────────

  /** Return a JSON-serializable snapshot of live bot state for CLI & Web GUI. */
  getStatusSnapshot() {
    const mem = process.memoryUsage();
    return {
      status: this._status,
      qr: this._lastQr,
      uptimeMs: Date.now() - this._startedAt,
      dashboardUrl: this.dashboard?.url ?? null,
      commandCount: this.plugins._uniqueCommands?.length ?? this.plugins.list().length,
      user: this.sock?.user
        ? { id: this.sock.user.id, name: this.sock.user.name || "Botify" }
        : null,
      stats: { ...this._stats },
      engine: {
        activePartitions: this._partitionQueue?.activePartitions ?? 0,
        groupCacheSize: this._groupCache?.size ?? 0,
      },
      memory: {
        heapUsed: mem.heapUsed,
        rss: mem.rss,
      },
      config: {
        prefix: this.options.prefix,
        concurrency: this.options.concurrency,
        antiSpam: this.options.antiSpam.enabled,
        defaultCooldown: this.options.defaultCooldown,
        sessionPath: this.options.sessionPath,
        logLevel: this.options.logLevel,
      },
    };
  }

  /** Return the N most recent activity log entries. */
  getRecentLogs(limit = 50) {
    return this._logs.slice(-limit);
  }

  /** Clear the in-memory activity log ring buffer. */
  clearLogs() {
    this._logs.length = 0;
  }

  _setStatus(status) {
    this._status = status;
    this.dashboard?.broadcastStatus();
  }

  _recordLog(level, message, opts = {}) {
    const entry = {
      time: new Date().toTimeString().slice(0, 8),
      level,
      message: String(message),
    };
    this._logs.push(entry);
    if (this._logs.length > 250) {
      this._logs.shift();
    }
    this.dashboard?.broadcastLog(entry);
    if (opts.printToCli !== false && this.cli?._active) {
      this.cli.log(level, entry.message);
    }
    return entry;
  }

  // ── Internals shared by every ./bot/*.js mixin ────────────────────────────

  _emit(event, ...args) {
    const handlers = this._listeners.get(event);
    if (!handlers || handlers.length === 0) return;
    for (let i = 0; i < handlers.length; i++) {
      try {
        const res = handlers[i](...args);
        if (res !== undefined && typeof res?.then === "function") {
          res.catch((err) => this._handleError(err, null));
        }
      } catch (err) {
        this._handleError(err, null);
      }
    }
  }

  async _handleError(error, ctx) {
    this._stats.errors++;
    this._recordLog("error", error?.message || String(error));
    if (this._errorHandlers.length === 0) {
      if (!this.cli?._active) {
        console.error("[botify] Unhandled error in command/middleware:", error);
      }
      return;
    }
    for (const fn of this._errorHandlers) {
      try {
        await fn(error, ctx);
      } catch (handlerError) {
        this._recordLog("error", `Error inside onError handler: ${handlerError?.message || handlerError}`);
      }
    }
  }
}

// ── Assemble the prototype from focused, single-purpose mixins ───────────
// Order is presentation-only; grouping mirrors the file layout under ./bot/.
Object.assign(
  Bot.prototype,
  registerBuiltinsMethods, // _registerBuiltinMiddlewares
  connectionMethods,       // start, stop, _handleConnectionUpdate
  dispatchMethods,         // _handleMessagesUpsert, _dispatchIncoming
  reconnectMethods,        // _handleDisconnect, _nextReconnectDelay, _clearReconnectTimer
);