import assert from "node:assert/strict";
import { Bot, BotifyCLI, WebDashboard, qrToSvg, ui } from "../src/index.js";

console.log("✨ ======================================================= ✨");
console.log("✨       TEST SUITE: GEMINI CLI & WEB DASHBOARD GUI        ✨");
console.log("✨ ======================================================= ✨\n");

// 1. Test QR to SVG generator
{
  console.log("1. Testing QR SVG generation...");
  const svg = qrToSvg("2@botify-test-qr-payload");
  assert.ok(svg.startsWith("<svg "), "Must start with <svg");
  assert.ok(svg.includes("<path d="), "Must contain vector path");
  assert.ok(svg.endsWith("</svg>"), "Must end with </svg>");
  console.log("  ✔ QR SVG generated cleanly (" + svg.length + " bytes).");
}

// 2. Test BotifyCLI rendering & slash commands
{
  console.log("\n2. Testing Gemini-style CLI interface...");
  const bot = new Bot({
    prefix: "!",
    cli: { enabled: true, interactive: false },
    dashboard: { enabled: false },
  });

  bot.command("ping", () => {}, { category: "General", description: "Ping bot" });
  bot.command("info", () => {}, { category: "General", description: "Sender info", cooldown: 5000 });

  const cli = new BotifyCLI(bot, { interactive: false });
  const captured = [];
  cli._writeRaw = (txt) => captured.push(txt);
  cli._printLine = (txt) => captured.push(txt);

  cli.renderSplash();
  const splashPlain = ui.stripAnsi(captured.join(""));
  assert.ok(splashPlain.includes("Botify WA"), "Splash must include Botify WA");
  assert.ok(splashPlain.includes("Workspace Session"), "Splash must include Workspace Session card");

  captured.length = 0;
  await cli._handleCommand("/help");
  assert.ok(ui.stripAnsi(captured.join("")).includes("/status"), "/help must list /status");

  captured.length = 0;
  await cli._handleCommand("/status");
  assert.ok(ui.stripAnsi(captured.join("")).includes("Live Telemetry"), "/status must render Live Telemetry");

  captured.length = 0;
  await cli._handleCommand("/plugins");
  const pluginsPlain = ui.stripAnsi(captured.join(""));
  assert.ok(pluginsPlain.includes("!ping"), "/plugins must list !ping");
  assert.ok(pluginsPlain.includes("!info"), "/plugins must list !info");

  console.log("  ✔ Gemini-style CLI splash & slash commands passed.");
}

// 3. Test WebDashboard HTTP API + HTML + QR + Telemetry
{
  console.log("\n3. Testing Web Dashboard GUI server...");
  const bot = new Bot({
    prefix: "!",
    cli: { enabled: false },
    dashboard: { enabled: true, port: 0, host: "127.0.0.1" },
  });

  bot.command("ping", () => {}, {
    aliases: ["p"],
    category: "General",
    description: "Check latency",
    cooldown: 3000,
  });

  const dashboard = new WebDashboard(bot, { port: 0, host: "127.0.0.1" });
  bot.dashboard = dashboard;
  const url = await dashboard.start();

  try {
    assert.ok(url.startsWith("http://127.0.0.1:"), "Dashboard URL must be active");

    // Simulate QR state & log entry
    bot._lastQr = "2@simulated-whatsapp-qr";
    bot._setStatus("qr");
    bot._recordLog("cmd", "[cmd] Budi -> !ping", { printToCli: false });

    // GET /
    const htmlRes = await fetch(url + "/");
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes("Botify WA Dashboard"), "HTML must contain dashboard title");

    // GET /api/status
    const statusRes = await fetch(url + "/api/status");
    assert.equal(statusRes.status, 200);
    const status = await statusRes.json();
    assert.equal(status.status, "qr");
    assert.ok(status.qrSvg && status.qrSvg.startsWith("<svg"), "Status must include qrSvg when in QR state");
    assert.equal(status.commandCount, 1);

    // GET /api/commands
    const cmdRes = await fetch(url + "/api/commands");
    assert.equal(cmdRes.status, 200);
    const cmds = await cmdRes.json();
    assert.equal(cmds.prefix, "!");
    assert.equal(cmds.categories.General.length, 1);
    assert.equal(cmds.categories.General[0].name, "ping");

    // GET /api/logs
    const logsRes = await fetch(url + "/api/logs");
    assert.equal(logsRes.status, 200);
    const logs = await logsRes.json();
    assert.equal(logs.length, 1);
    assert.equal(logs[0].level, "cmd");

    // POST /api/control (clearLogs)
    const clearRes = await fetch(url + "/api/control", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "clearLogs" }),
    });
    assert.equal(clearRes.status, 200);
    assert.equal(bot.getRecentLogs().length, 0);

    console.log(`  ✔ Web Dashboard GUI (${url}) HTML & all API endpoints passed.`);
  } finally {
    await dashboard.stop();
  }
}

console.log("\n🎉 ALL CLI & WEB DASHBOARD TESTS PASSED! 🚀\n");
