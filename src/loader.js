/**
 * loadPlugins
 * -----------
 * Auto-scans a directory (optionally recursively) and dynamically imports
 * every `.js` file as a plugin. Each plugin file must export a default
 * function that receives the Bot instance and registers its commands/middlewares.
 */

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

/**
 * @param {import('./Bot.js').Bot} bot
 * @param {string} [pluginsDir="./plugins"]  Path to the plugins directory.
 * @param {{ recursive?: boolean }} [opts]   Set `recursive: true` to scan subfolders.
 * @returns {Promise<{ loaded: string[], failed: Array<{ file: string, error: unknown }> }>}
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
      const mod = await import(pathToFileURL(filePath).href);

      if (typeof mod.default !== "function") {
        throw new TypeError(
          `Plugin must export a default function — got ${typeof mod.default}`
        );
      }

      await mod.default(bot);
      loaded.push(label);
    } catch (error) {
      console.error(`[botify] failed to load plugin "${label}":`, error);
      failed.push({ file: label, error });
    }
  }

  console.log(
    `[botify] loaded ${loaded.length} plugin(s): ${loaded.join(", ")}`
  );

  return { loaded, failed };
}
