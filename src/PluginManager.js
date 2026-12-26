/**
 * PluginManager
 * -------------
 * Registers commands and middleware, then dispatches incoming messages
 * to the right handler.
 *
 * Optimizations Applied:
 * 1. Algorithmic Redesign of list() / listByCategory():
 *    - Replaced O(N^2) quadratic search & filter with O(N) direct indexed lookup.
 *    - Commands and sub-commands track their canonical names and aliases directly.
 * 2. MISD Execution Pipeline:
 *    - Uses executeMiddlewarePipeline with Hybrid Sync/Async fast-path.
 *    - Avoids microtask Promise allocation overhead for synchronous middleware passes.
 * 3. Monomorphic Registry Shapes:
 *    - Command definitions have fixed object shapes for optimal V8 inline caching.
 */

import { executeMiddlewarePipeline } from "./engine/pipeline.js";

/**
 * Returned by `PluginManager#command()` (and thus `bot.command()`) so
 * nested sub-commands can be registered fluently.
 */
export class CommandBuilder {
  constructor(manager, entry) {
    this._manager = manager;
    this._entry = entry;
  }

  /**
   * Register a nested sub-command (e.g. "ban" under "admin" → `!admin ban`).
   * @param {string} name
   * @param {(ctx: import('./Context.js').Context) => any} handler
   * @param {{
   *   description?: string,
   *   aliases?:     string[],
   *   cooldown?:    number,
   *   owner?:       boolean,
   *   admin?:       boolean
   * }} [opts]
   * @returns {CommandBuilder} itself, so `.sub()` calls can be chained
   */
  sub(name, handler, opts = {}) {
    this._manager._registerSub(this._entry, name, handler, opts);
    return this;
  }
}

export class PluginManager {
  constructor() {
    /**
     * Fast-lookup map: key (canonical name or alias) → command entry
     * @type {Map<string, object>}
     */
    this.commands = new Map();

    /**
     * Unique registered top-level command entries (preserves insertion order)
     * @type {Array<object>}
     */
    this._uniqueCommands = [];

    /** @type {Array<Function>} */
    this.middlewares = [];

    /** @type {Map<string, Array<object>> | null} */
    this._categoryCache = null;
  }

  /**
   * Register a top-level command.
   * @param {string} name - command name without prefix (e.g. "ping")
   * @param {(ctx: import('./Context.js').Context) => any} handler
   * @param {{
   *   description?: string,
   *   aliases?:     string[],
   *   category?:    string,   // grouping label, e.g. "Media" — read by !menu
   *   cooldown?:    number,   // ms — read by the cooldown middleware
   *   owner?:       boolean,  // read by the permission middleware
   *   admin?:       boolean   // read by the permission middleware
   * }} [opts]
   * @returns {CommandBuilder} use `.sub()` on it to add nested sub-commands
   */
  command(name, handler, opts = {}) {
    const canonicalName = name.toLowerCase();
    const aliases = (opts.aliases ?? []).map((a) => a.toLowerCase());

    const entry = {
      name: canonicalName,
      aliases,
      handler,
      description: opts.description ?? "",
      category:    opts.category    ?? null,
      cooldown:    opts.cooldown    ?? 0,
      owner:       opts.owner       ?? false,
      admin:       opts.admin       ?? false,
      subcommands: new Map(),
      _uniqueSubcommands: [],
    };

    const existing = this.commands.get(canonicalName);
    if (existing && existing.name === canonicalName) {
      const idx = this._uniqueCommands.indexOf(existing);
      if (idx !== -1) this._uniqueCommands.splice(idx, 1);
      // Clean up stale aliases from the overwritten command so they don't split-brain
      for (let i = 0; i < existing.aliases.length; i++) {
        const oldAlias = existing.aliases[i];
        if (this.commands.get(oldAlias) === existing) {
          this.commands.delete(oldAlias);
        }
      }
    }

    this.commands.set(canonicalName, entry);
    for (let i = 0; i < aliases.length; i++) {
      this.commands.set(aliases[i], entry);
    }

    this._uniqueCommands.push(entry);
    this._categoryCache = null; // invalidate category cache

    return new CommandBuilder(this, entry);
  }

  /**
   * Internal: register a sub-command onto an existing parent entry.
   * @param {object} parentEntry
   * @param {string} name
   * @param {Function} handler
   * @param {object} opts
   */
  _registerSub(parentEntry, name, handler, opts = {}) {
    const canonicalName = name.toLowerCase();
    const aliases = (opts.aliases ?? []).map((a) => a.toLowerCase());

    const subEntry = {
      name: canonicalName,
      aliases,
      handler,
      description: opts.description ?? "",
      cooldown: opts.cooldown ?? parentEntry.cooldown ?? 0,
      owner:    opts.owner    ?? parentEntry.owner     ?? false,
      admin:    opts.admin    ?? parentEntry.admin     ?? false,
      parent:   parentEntry,
    };

    parentEntry.subcommands.set(canonicalName, subEntry);
    for (let i = 0; i < aliases.length; i++) {
      parentEntry.subcommands.set(aliases[i], subEntry);
    }
    parentEntry._uniqueSubcommands.push(subEntry);
    this._categoryCache = null;
  }

  /**
   * Register a middleware that runs before command dispatch.
   * Return `false` from a middleware to stop the chain.
   * @param {(ctx: import('./Context.js').Context) => any} fn
   */
  use(fn) {
    this.middlewares.push(fn);
    return this;
  }

  /**
   * List all unique registered top-level commands.
   * O(N) linear time (optimized from legacy O(N^2)).
   */
  list() {
    const len = this._uniqueCommands.length;
    const out = new Array(len);

    for (let i = 0; i < len; i++) {
      const entry = this._uniqueCommands[i];
      out[i] = {
        name: entry.name,
        aliases: entry.aliases,
        description: entry.description,
        category:    entry.category,
        cooldown:    entry.cooldown,
        owner:       entry.owner,
        admin:       entry.admin,
        subcommands: this._listSubcommands(entry),
      };
    }
    return out;
  }

  /**
   * Same as `list()`, but grouped by `category` (insertion-ordered).
   * Commands without a `category` are grouped under `uncategorized`.
   * @returns {Map<string, Array<object>>}
   */
  listByCategory() {
    if (this._categoryCache) return this._categoryCache;

    const grouped = new Map();
    const all = this.list();
    const len = all.length;

    for (let i = 0; i < len; i++) {
      const cmd = all[i];
      const cat = cmd.category ?? "uncategorized";
      let list = grouped.get(cat);
      if (!list) {
        list = [];
        grouped.set(cat, list);
      }
      list.push(cmd);
    }

    this._categoryCache = grouped;
    return grouped;
  }

  /** Dedup + shape a parent entry's sub-commands in O(M) time. */
  _listSubcommands(entry) {
    const subs = entry._uniqueSubcommands;
    if (!subs || subs.length === 0) return [];

    const len = subs.length;
    const out = new Array(len);

    for (let i = 0; i < len; i++) {
      const sub = subs[i];
      out[i] = {
        name: sub.name,
        aliases: sub.aliases,
        description: sub.description,
        cooldown:    sub.cooldown,
        owner:       sub.owner,
        admin:       sub.admin,
      };
    }
    return out;
  }

  has(name) {
    return this.commands.has(name.toLowerCase());
  }

  /**
   * Given a top-level entry and the parsed args, figure out whether the
   * first arg matches a registered sub-command. Doesn't mutate anything.
   * @param {object} entry
   * @param {string[]} args
   * @returns {{ target: object, subcommand: string|null, args: string[] }}
   */
  _resolveTarget(entry, args) {
    if (entry.subcommands.size > 0 && args.length > 0) {
      const subKey = args[0].toLowerCase();
      const subEntry = entry.subcommands.get(subKey);
      if (subEntry) {
        return { target: subEntry, subcommand: subKey, args: args.slice(1) };
      }
    }
    return { target: entry, subcommand: null, args };
  }

  /**
   * Attach command entry, run middlewares via MISD pipeline, then call the handler.
   * Never throws — errors are caught and returned as a result object.
   *
   * @param {string} name
   * @param {import('./Context.js').Context} ctx
   * @returns {Promise<
   *   | { status: "not_found" }
   *   | { status: "stopped" }
   *   | { status: "ok" }
   *   | { status: "error", error: unknown }
   * >}
   */
  async dispatch(name, ctx) {
    const key = name.toLowerCase();
    const entry = this.commands.get(key);
    if (!entry) return { status: "not_found" };

    const resolved = this._resolveTarget(entry, ctx.args);

    try {
      ctx._commandEntry = resolved.target;
      ctx.subcommand = resolved.subcommand;

      // MISD Pipeline Execution (Sync/Async hybrid)
      const allowed = await executeMiddlewarePipeline(this.middlewares, ctx);
      if (!allowed) return { status: "stopped" };

      const originalArgs = ctx.args;
      if (resolved.subcommand) ctx.args = resolved.args;
      try {
        await resolved.target.handler(ctx);
      } finally {
        ctx.args = originalArgs;
      }

      return { status: "ok" };
    } catch (error) {
      return { status: "error", error };
    }
  }
}
