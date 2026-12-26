#!/usr/bin/env node
/**
 * botify-wa CLI (Gemini-CLI aesthetic)
 * ------------------------------------
 * Usage:
 *   npx botify-wa build <bot-name>   Scaffold a new bot workspace
 *   npx botify-wa start [--port 3000] Launch bot in current workspace with CLI + Web GUI
 *   npx botify-wa version            Print the installed framework version
 *   npx botify-wa help               Show this help
 */

import { existsSync, mkdirSync, copyFileSync, readdirSync, statSync } from "fs";
import { writeFileSync, readFileSync } from "fs";
import { resolve, join, dirname } from "path";
import { fileURLToPath } from "url";
import {
  BOTIFY_LOGO,
  colors,
  gradientBanner,
  gradientLine,
  roundedBox,
} from "../src/ui/ansi.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATES_DIR = resolve(__dirname, "../src/templates");

function version() {
  const pkg = JSON.parse(
    readFileSync(resolve(__dirname, "../package.json"), "utf8")
  );
  return pkg.version;
}

function ok(msg)   { console.log(`  ${colors.green("✔")}  ${msg}`); }
function info(msg) { console.log(`  ${colors.cyan("ℹ")}  ${msg}`); }
function err(msg)  { console.error(`  ${colors.red("✖")}  ${msg}`); }

/**
 * Copy every file from srcDir into destDir, creating subdirectories as
 * needed. Skips files that already exist so re-running is safe.
 */
function copyDir(srcDir, destDir, rootDest, results) {
  mkdirSync(destDir, { recursive: true });

  for (const entry of readdirSync(srcDir)) {
    const srcPath  = join(srcDir, entry);
    const destPath = join(destDir, entry);

    if (statSync(srcPath).isDirectory()) {
      copyDir(srcPath, destPath, rootDest, results);
      continue;
    }

    const rel = destPath.slice(rootDest.length + 1);

    if (existsSync(destPath)) {
      results.skipped.push(rel);
    } else {
      copyFileSync(srcPath, destPath);
      results.created.push(rel);
    }
  }
}

function printHeader(subtitle) {
  console.log("");
  console.log(gradientBanner(BOTIFY_LOGO));
  console.log(`  ${gradientLine(`✦ Botify WA v${version()}  ·  ${subtitle}`)}`);
  console.log("");
}

function showHelp() {
  printHeader("WhatsApp Bot Framework CLI");

  const cmdLines = [
    `${colors.cyan("build")} ${colors.white("<bot-name>")}     ${colors.slate("Scaffold a new bot workspace in ./<bot-name>/")}`,
    `${colors.cyan("start")} ${colors.dim("[--port 3000]")}  ${colors.slate("Boot workspace with Gemini CLI + Web Dashboard")}`,
    `${colors.cyan("version")}              ${colors.slate("Print the installed framework version")}`,
    `${colors.cyan("help")}                 ${colors.slate("Show this help message")}`,
  ];

  const exLines = [
    `${colors.purple("$")} ${colors.white("npx botify-wa build my-bot")}`,
    `${colors.purple("$")} ${colors.white("cd my-bot && npm install && node index.js")}`,
    `${colors.purple("$")} ${colors.white("npx botify-wa start --port 3000")}`,
  ];

  console.log(roundedBox(cmdLines, { title: gradientLine("✦ Commands"), width: 68 }));
  console.log("");
  console.log(roundedBox(exLines, { title: gradientLine("✦ Quick Start"), width: 68 }));
  console.log("");
}

function runBuild(botName) {
  if (!botName) {
    err("Please provide a bot name.");
    console.log(`  Usage: ${colors.bold("npx botify-wa build <bot-name>")}`);
    process.exit(1);
  }

  const safeName = botName
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "");

  if (!safeName) {
    err(`"${botName}" is not a valid bot name.`);
    process.exit(1);
  }

  const dest = resolve(process.cwd(), safeName);
  printHeader(`Scaffolding ${safeName}`);

  if (existsSync(dest) && readdirSync(dest).length > 0) {
    err(`Directory "${safeName}" already exists and is not empty.`);
    err("Pick a different name or remove the directory first.");
    process.exit(1);
  }

  const results = { created: [], skipped: [] };
  copyDir(TEMPLATES_DIR, dest, dest, results);

  const pkgPath = join(dest, "package.json");
  if (!existsSync(pkgPath)) {
    const pkg = {
      name:    safeName,
      version: "1.0.0",
      type:    "module",
      engines: { node: ">=20.0.0" },
      scripts: {
        start: "node index.js",
        dev:   "node --watch index.js",
      },
      dependencies: {
        "botify-wa": `^${version()}`,
      },
    };
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
    results.created.push("package.json");
  } else {
    results.skipped.push("package.json");
  }

  const gitignorePath = join(dest, ".gitignore");
  if (!existsSync(gitignorePath)) {
    writeFileSync(
      gitignorePath,
      [
        "node_modules/",
        "session/",
        ".env",
        "*.log",
        "",
      ].join("\n")
    );
    results.created.push(".gitignore");
  } else {
    results.skipped.push(".gitignore");
  }

  for (const f of results.created) ok(f);
  for (const f of results.skipped) info(`${f} ${colors.dim("(already exists, skipped)")}`);

  console.log("");
  console.log(
    roundedBox(
      [
        `${colors.green("✔")} Workspace ${colors.bold(safeName)} is ready!`,
        "",
        `  ${colors.purple("$")} ${colors.white(`cd ${safeName}`)}`,
        `  ${colors.purple("$")} ${colors.white("npm install")}`,
        `  ${colors.purple("$")} ${colors.white("node index.js")}`,
        "",
        `${colors.slate("Web Dashboard:")} ${colors.cyan("http://127.0.0.1:3000")} ${colors.dim("(enabled in config.bt)")}`,
        `${colors.slate("Add commands:")}  drop a .js file in ${colors.white("plugins/")}`,
      ],
      { title: gradientLine("✦ Next Steps"), width: 68 }
    )
  );
  console.log("");
}

async function runStart(extraArgs) {
  let port = 3000;
  const portIdx = extraArgs.indexOf("--port");
  if (portIdx !== -1 && extraArgs[portIdx + 1]) {
    port = Number(extraArgs[portIdx + 1]) || 3000;
  }

  const { Bot, loadPlugins } = await import("../src/index.js");
  const bot = new Bot({
    cli: { enabled: true },
    dashboard: { enabled: true, port },
  });

  const pluginsDir = resolve(process.cwd(), "./plugins");
  if (existsSync(pluginsDir)) {
    await loadPlugins(bot, pluginsDir);
  }

  await bot.start();
}

// ── router ────────────────────────────────────────────────────────────────────

const [,, cmd, ...args] = process.argv;

switch (cmd) {
  case "build":
    runBuild(args[0]);
    break;
  case "start":
    await runStart(args);
    break;
  case "version":
  case "-v":
  case "--version":
    console.log(version());
    break;
  case "help":
  case "-h":
  case "--help":
  default:
    showHelp();
}
