/**
 * cli.js
 * ------
 * Gemini-CLI-inspired starting interface and interactive slash-command REPL
 * for Botify WA.
 *
 * Features:
 * - TrueColor gradient ASCII art banner (Blue -> Purple -> Coral)
 * - Rounded status & architecture summary card
 * - Non-blocking interactive prompt (`/help`, `/status`, `/plugins`, `/logs`, `/qr`, `/dashboard`, `/clear`, `/restart`, `/quit`)
 * - Smart log rendering that preserves the active input line without garbling
 */

import readline from "readline";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import qrcode from "qrcode-terminal";
import {
  BOTIFY_LOGO,
  colors,
  gradientBanner,
  gradientLine,
  roundedBox,
  formatUptime,
  statusBadge,
} from "./ansi.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

function getFrameworkVersion() {
  try {
    const pkg = JSON.parse(
      readFileSync(resolve(__dirname, "../../package.json"), "utf8")
    );
    return pkg.version || "1.0.2";
  } catch {
    return "1.0.2";
  }
}

export class BotifyCLI {
  /**
   * @param {import('../Bot.js').Bot} bot
   * @param {{ interactive?: boolean, clearOnStart?: boolean }} [opts]
   */
  constructor(bot, opts = {}) {
    this.bot = bot;
    this.interactive = opts.interactive ?? Boolean(process.stdin.isTTY);
    this.clearOnStart = opts.clearOnStart ?? false;
    this.version = getFrameworkVersion();
    this._rl = null;
    this._active = false;
    this._promptPrefix = `${colors.purple("✦")} ${colors.blue("botify")} ${colors.border("❯")} `;
  }

  /**
   * Render the Gemini-CLI-style startup splash screen and info card.
   */
  renderSplash() {
    if (this.clearOnStart && process.stdout.isTTY) {
      process.stdout.write("\x1b[2J\x1b[0f");
    }

    const banner = gradientBanner(BOTIFY_LOGO);
    const subtitle = gradientLine(
      `✦ Botify WA v${this.version}  ·  High-Performance WhatsApp Bot Framework`
    );

    const status = this.bot.getStatusSnapshot();
    const dashUrl = status.dashboardUrl
      ? colors.cyan(status.dashboardUrl)
      : colors.dim("disabled (set dashboard: { enabled: true })");

    const cardLines = [
      `${colors.slate("Status")}      ${statusBadge(status.status)}  ${colors.dim(status.user?.name ? `(${status.user.name})` : "")}`,
      `${colors.slate("Prefix")}      ${colors.white(colors.bold(this.bot.options.prefix))}   ${colors.border("│")}   ${colors.slate("Commands")}  ${colors.white(colors.bold(String(status.commandCount)))}   ${colors.border("│")}   ${colors.slate("Concurrency")}  ${colors.cyan(`${this.bot.options.concurrency} MIMD`)}`,
      `${colors.slate("Session")}     ${colors.dim(this.bot.options.sessionPath)}`,
      `${colors.slate("Dashboard")}   ${dashUrl}`,
      `${colors.slate("Engine")}      ${colors.purple("Flynn MIMD PartitionQueue")} ${colors.border("·")} ${colors.blue("V8 Unrolled LUT")} ${colors.border("·")} ${colors.cyan("LRU Cache")}`,
    ];

    const tips = [
      `${colors.dim("Tips for getting started:")}`,
      `  ${colors.purple("1.")} Type ${colors.white("/help")} to view interactive CLI commands.`,
      `  ${colors.purple("2.")} Type ${colors.white("/status")} for live metrics or ${colors.white("/plugins")} to inspect commands.`,
      `  ${colors.purple("3.")} Open ${colors.cyan(status.dashboardUrl || "Web Dashboard")} for the visual GUI & QR scanner.`,
    ];

    const out = [
      "",
      banner,
      `  ${subtitle}`,
      "",
      roundedBox(cardLines, {
        title: gradientLine("✦ Workspace Session"),
        width: 68,
      }),
      "",
      ...tips,
      "",
    ].join("\n");

    this._writeRaw(out + "\n");
  }

  /**
   * Print a formatted event/log line cleanly without corrupting the active REPL prompt.
   * @param {"info"|"success"|"warn"|"error"|"cmd"|"event"} level
   * @param {string} message
   */
  log(level, message) {
    const time = colors.dim(new Date().toTimeString().slice(0, 8));
    let badge;
    switch (level) {
      case "success":
        badge = colors.green("✔");
        break;
      case "warn":
        badge = colors.yellow("▲");
        break;
      case "error":
        badge = colors.red("✖");
        break;
      case "cmd":
        badge = colors.purple("✦");
        break;
      case "event":
        badge = colors.cyan("◈");
        break;
      case "info":
      default:
        badge = colors.blue("ℹ");
        break;
    }

    this._printLine(`${time} ${badge} ${message}`);
  }

  /**
   * Print a QR code inside a neat Gemini-style header block.
   */
  printQR(qr) {
    if (!qr) return;
    this._printLine("");
    this._printLine(
      `${colors.purple("✦")} ${colors.bold("Scan QR Code")} ${colors.dim("with WhatsApp → Linked Devices")}`
    );
    qrcode.generate(qr, { small: true }, (qrText) => {
      const indented = qrText
        .split("\n")
        .map((l) => `  ${l}`)
        .join("\n");
      this._printLine(indented);
    });
  }

  /**
   * Start the interactive Gemini-style slash-command prompt.
   */
  start() {
    if (this._active) return;
    this._active = true;

    this.renderSplash();

    if (!this.interactive || !process.stdin.isTTY) {
      return;
    }

    this._rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: this._promptPrefix,
      terminal: true,
    });

    this._rl.on("line", async (raw) => {
      const input = raw.trim();
      if (!input) {
        this._rl?.prompt();
        return;
      }
      await this._handleCommand(input);
      if (this._active && this._rl) {
        this._rl.prompt();
      }
    });

    this._rl.on("SIGINT", async () => {
      this._printLine(`\n${colors.yellow("▲")} Shutting down Botify gracefully...`);
      await this.bot.stop();
      process.exit(0);
    });

    this._rl.prompt();
  }

  /**
   * Stop the interactive prompt cleanly.
   */
  stop() {
    this._active = false;
    if (this._rl) {
      this._rl.close();
      this._rl = null;
    }
  }

  /**
   * Execute a CLI slash command (e.g. /help, /status, /plugins).
   * @param {string} input
   */
  async _handleCommand(input) {
    const cmd = input.startsWith("/") ? input.slice(1).split(/\s+/)[0].toLowerCase() : input.toLowerCase();

    switch (cmd) {
      case "help":
      case "?": {
        const lines = [
          `${colors.cyan("/help")}        ${colors.slate("Show this interactive command list")}`,
          `${colors.cyan("/status")}      ${colors.slate("Live connection, uptime, memory & engine telemetry")}`,
          `${colors.cyan("/plugins")}     ${colors.slate("List all registered commands & categories")}`,
          `${colors.cyan("/logs")}        ${colors.slate("Show the 12 most recent activity logs")}`,
          `${colors.cyan("/qr")}          ${colors.slate("Re-display the active WhatsApp pairing QR code")}`,
          `${colors.cyan("/dashboard")}   ${colors.slate("Show the Web Dashboard GUI URL")}`,
          `${colors.cyan("/restart")}     ${colors.slate("Reconnect the WhatsApp socket")}`,
          `${colors.cyan("/clear")}       ${colors.slate("Clear terminal and re-render the splash header")}`,
          `${colors.cyan("/quit")}        ${colors.slate("Gracefully stop Botify and exit")}`,
        ];
        this._writeRaw("\n" + roundedBox(lines, { title: gradientLine("✦ CLI Commands"), width: 68 }) + "\n\n");
        break;
      }

      case "status":
      case "stats": {
        const s = this.bot.getStatusSnapshot();
        const memMb = (s.memory.heapUsed / 1024 / 1024).toFixed(1);
        const rssMb = (s.memory.rss / 1024 / 1024).toFixed(1);
        const lines = [
          `${colors.slate("Connection")}   ${statusBadge(s.status)}  ${colors.dim(s.user?.id || "not paired")}`,
          `${colors.slate("Uptime")}       ${colors.white(formatUptime(s.uptimeMs))}`,
          `${colors.slate("Messages")}     ${colors.cyan(String(s.stats.messagesReceived))} received  ${colors.border("·")}  ${colors.purple(String(s.stats.commandsExecuted))} commands  ${colors.border("·")}  ${colors.red(String(s.stats.errors))} errors`,
          `${colors.slate("Engine")}       ${colors.white(String(s.engine.activePartitions))} active MIMD queues  ${colors.border("·")}  ${colors.white(String(s.engine.groupCacheSize))} cached groups`,
          `${colors.slate("Memory")}       ${colors.white(`${memMb} MB`)} heap  ${colors.border("·")}  ${colors.dim(`${rssMb} MB RSS`)}  ${colors.border("·")}  ${colors.dim(`Node ${process.version}`)}`,
        ];
        this._writeRaw("\n" + roundedBox(lines, { title: gradientLine("✦ Live Telemetry"), width: 68 }) + "\n\n");
        break;
      }

      case "plugins":
      case "commands": {
        const grouped = this.bot.plugins.listByCategory();
        if (grouped.size === 0) {
          this.log("warn", "No commands registered yet.");
          break;
        }
        const lines = [];
        for (const [cat, cmds] of grouped.entries()) {
          lines.push(colors.bold(colors.purple(`▸ ${cat}`)));
          for (const c of cmds) {
            const aliasStr = c.aliases.length ? colors.dim(` (${c.aliases.join(", ")})`) : "";
            const desc = c.description ? colors.slate(` — ${c.description}`) : "";
            lines.push(`  ${colors.cyan(this.bot.options.prefix + c.name)}${aliasStr}${desc}`);
          }
        }
        this._writeRaw("\n" + roundedBox(lines, { title: gradientLine("✦ Registered Commands"), width: 68 }) + "\n\n");
        break;
      }

      case "logs": {
        const recent = this.bot.getRecentLogs(12);
        if (recent.length === 0) {
          this.log("info", "No activity logs yet.");
          break;
        }
        const lines = recent.map(
          (l) => `${colors.dim(l.time)} ${colors.purple("[" + l.level + "]")} ${l.message}`
        );
        this._writeRaw("\n" + roundedBox(lines, { title: gradientLine("✦ Recent Logs"), width: 68 }) + "\n\n");
        break;
      }

      case "qr": {
        const s = this.bot.getStatusSnapshot();
        if (s.qr) {
          this.printQR(s.qr);
        } else if (s.status === "online") {
          this.log("success", "Already connected to WhatsApp — no QR needed.");
        } else {
          this.log("warn", "No active QR code yet. Waiting for WhatsApp socket...");
        }
        break;
      }

      case "dashboard":
      case "gui":
      case "web": {
        const s = this.bot.getStatusSnapshot();
        if (s.dashboardUrl) {
          this.log("info", `Web Dashboard GUI is live at ${colors.cyan(colors.bold(s.dashboardUrl))}`);
        } else {
          this.log("warn", "Web Dashboard is disabled. Enable with `new Bot({ dashboard: { enabled: true } })`.");
        }
        break;
      }

      case "restart":
      case "reconnect": {
        this.log("warn", "Restarting WhatsApp connection...");
        await this.bot.stop({ keepDashboard: true, keepCli: true });
        await this.bot.start();
        break;
      }

      case "clear":
      case "cls": {
        process.stdout.write("\x1b[2J\x1b[0f");
        this.renderSplash();
        break;
      }

      case "quit":
      case "exit": {
        this.log("warn", "Stopping Botify...");
        await this.bot.stop();
        process.exit(0);
        break;
      }

      default: {
        this.log("warn", `Unknown CLI command "${input}". Type ${colors.white("/help")} for available commands.`);
      }
    }
  }

  /** Write a single log line while preserving the user's current readline buffer. */
  _printLine(line) {
    if (this._rl && process.stdout.isTTY) {
      readline.clearLine(process.stdout, 0);
      readline.cursorTo(process.stdout, 0);
      process.stdout.write(line + "\n");
      this._rl.prompt(true);
    } else {
      process.stdout.write(line + "\n");
    }
  }

  _writeRaw(text) {
    process.stdout.write(text);
  }
}
