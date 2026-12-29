/**
 * loadPlugins
 * -----------
 * Auto-scans a directory (optionally recursively) and dynamically imports
 * every `.js` file as a plugin. Each plugin file must export a default
 * function that receives the Bot instance and registers its commands/middlewares.
 */

import { watch } from "fs";
import { readdir, stat } from "fs/promises";
import { resolve, join, extname, relative } from "path";
import { pathToFileURL } from "url";

async function collectJsFiles(dir, recursive) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (recursive) {
        files.push(...(await collectJsFiles(full, true)));
      }
    } else if (entry.isFile() && extname(entry.name) === ".js") {
      files.push(full);
    }
  }
  return files.sort();
}

async function loadSinglePlugin(bot, dir, filePath, cacheBust = false) {
  const label = relative(dir, filePath);
  const url = pathToFileURL(filePath).href + (cacheBust ? `?t=${Date.now()}` : "");
  const mod = await import(url);

  if (typeof mod.default !== "function") {
    throw new TypeError(
      `Plugin must export a default function — got ${typeof mod.default}`
    );
  }

  await mod.default(bot);
  return label;
}

/**
 * @param {import('./Bot.js').Bot} bot
 * @param {string} [pluginsDir="./plugins"]  Path to the plugins directory.
 * @param {{
 *   recursive?: boolean,
 *   watch?: boolean,
 *   onReload?: (info: { file: string, error?: unknown }) => void,
 * }} [opts]
 * @returns {Promise<{
 *   loaded: string[],
 *   failed: Array<{ file: string, error: unknown }>,
 *   stop?: () => void,
 * }>}
 */
export async function loadPlugins(bot, pluginsDir = "./plugins", opts = {}) {
  const dir = resolve(process.cwd(), pluginsDir);

  try {
    const st = await stat(dir);
    if (!st.isDirectory()) throw new Error("Not a directory");
  } catch {
    console.warn(`[botify] plugins directory not found: ${dir}`);
    return { loaded: [], failed: [] };
  }

  const filePaths = await collectJsFiles(dir, Boolean(opts.recursive));

  if (filePaths.length === 0) {
    console.warn(`[botify] no plugins found in: ${dir}`);
    return { loaded: [], failed: [] };
  }

  const loaded = [];
  const failed = [];

  for (const filePath of filePaths) {
    const label = relative(dir, filePath);
    try {
      await loadSinglePlugin(bot, dir, filePath, false);
      loaded.push(label);
    } catch (error) {
      console.error(`[botify] failed to load plugin "${label}":`, error);
      failed.push({ file: label, error });
    }
  }

  console.log(
    `[botify] loaded ${loaded.length} plugin(s): ${loaded.join(", ")}`
  );

  if (!opts.watch) {
    return { loaded, failed };
  }

  const timers = new Map();
  let watcher = null;
  try {
    watcher = watch(dir, { recursive: Boolean(opts.recursive) }, (_eventType, filename) => {
      if (!filename || extname(filename) !== ".js") return;
      const fullPath = resolve(dir, filename);
      const prev = timers.get(fullPath);
      if (prev) clearTimeout(prev);

      timers.set(
        fullPath,
        setTimeout(async () => {
          timers.delete(fullPath);
          try {
            const label = await loadSinglePlugin(bot, dir, fullPath, true);
            console.log(`[botify] hot-reloaded plugin: ${label}`);
            opts.onReload?.({ file: label });
          } catch (error) {
            const label = relative(dir, fullPath);
            console.error(`[botify] hot-reload failed for "${label}":`, error);
            opts.onReload?.({ file: label, error });
          }
        }, 150)
      );
    });
    if (watcher.unref) watcher.unref();
  } catch (error) {
    console.warn(`[botify] could not watch plugins directory "${dir}":`, error);
  }

  return {
    loaded,
    failed,
    stop: () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      watcher?.close();
    },
  };
}
