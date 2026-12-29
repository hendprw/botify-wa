import assert from "node:assert/strict";
import { Bot, Context, loadPlugins } from "../src/index.js";
import infoPlugin from "./plugins/info.js";
import locationPlugin from "./plugins/location.js";

console.log("🧪 ======================================================= 🧪");
console.log("🧪           TEST SUITE: BOTIFY PLUGIN FORMAT             🧪");
console.log("🧪 ======================================================= 🧪\n");

// ── 1. TEST DIRECT PLUGIN REGISTRATION ───────────────────────────────────────
{
  console.log("1. Testing Direct Plugin Registration via Function...");
  const bot = new Bot({ prefix: "!" });

  // Daftarkan plugin secara langsung
  infoPlugin(bot);
  locationPlugin(bot);

  assert.equal(bot.plugins.has("info"), true, "Command 'info' harus terdaftar");
  assert.equal(bot.plugins.has("lokasi"), true, "Command 'lokasi' harus terdaftar");

  const list = bot.plugins.list();
  const infoCmd = list.find((c) => c.name === "info");
  assert.ok(infoCmd, "Entri info harus ditemukan di bot.plugins.list()");
  assert.equal(infoCmd.category, "Umum");
  assert.equal(infoCmd.description, "Info tentang pengirim dan chat");
  assert.equal(infoCmd.cooldown, 5000);

  console.log("  ✔ Direct plugin registration passed.");
}

// ── 2. TEST DYNAMIC LOADING VIA loadPlugins() ────────────────────────────────
{
  console.log("\n2. Testing Dynamic Loading via loadPlugins()...");
  const bot = new Bot({ prefix: "!" });

  const summary = await loadPlugins(bot, "./test/plugins");
  assert.ok(summary.loaded.includes("info.js"), "info.js harus berhasil di-load");
  assert.ok(summary.loaded.includes("location.js"), "location.js harus berhasil di-load");
  assert.equal(summary.failed.length, 0, "Tidak boleh ada plugin yang gagal");

  console.log("  ✔ loadPlugins() dynamic loading passed.");
}

// ── 3. TEST EXECUTION: COMMAND 'info' (ARGS, SENDER, DESCRIBE CHAT) ─────────
{
  console.log("\n3. Testing Execution of 'info' Command...");
  const bot = new Bot({ prefix: "!" });
  infoPlugin(bot);

  let capturedReply = null;
  const mockSock = {
    user: { id: "6289999999:1@s.whatsapp.net" },
    sendMessage: async (jid, content) => {
      capturedReply = content.text;
      return { key: { id: "reply_msg_id" } };
    },
  };

  const rawMsg = {
    key: { remoteJid: "628123456789@s.whatsapp.net", id: "msg_123" },
    pushName: "Budi Santoso",
    message: { conversation: "!info parameterA parameterB" },
  };

  const ctx = new Context(mockSock, rawMsg, {
    prefix: bot.options.prefix,
    owners: bot.options.owners,
  });

  // Eksekusi dispatch melalui PluginManager
  const result = await bot.plugins.dispatch("info", ctx);
  assert.equal(result.status, "ok", "Dispatch info harus berstatus ok");
  assert.ok(capturedReply, "Harus menghasilkan balasan teks");

  assert.ok(capturedReply.includes("👤 *Pengirim:* Budi Santoso"), "Harus memuat pushName");
  assert.ok(capturedReply.includes("📱 *Nomor:* 628123456789"), "Harus memuat senderNumber");
  assert.ok(capturedReply.includes("🤖 *Prefix:* !"), "Harus memuat prefix");
  assert.ok(capturedReply.includes("📝 *Args:* parameterA, parameterB"), "Harus memuat args yang diparse");

  console.log("  ✔ Command 'info' executed with correct output:\n");
  console.log(capturedReply.split("\n").map((l) => `    ${l}`).join("\n"));
}

// ── 4. TEST COOLDOWN ON 'info' COMMAND ───────────────────────────────────────
{
  console.log("\n4. Testing Cooldown on 'info' Command (cooldown: 5_000ms)...");
  const bot = new Bot({ prefix: "!" });
  infoPlugin(bot);

  let cooldownEmitted = false;
  bot.on("cooldown", (ctx, remainingMs) => {
    cooldownEmitted = true;
    assert.ok(remainingMs > 0 && remainingMs <= 5000);
  });

  const mockSock = {
    user: { id: "6289999999@s.whatsapp.net" },
    sendMessage: async () => ({ key: { id: "1" } }),
  };

  const rawMsg = {
    key: { remoteJid: "userA@s.whatsapp.net", id: "msg_cd_1" },
    message: { conversation: "!info" },
  };

  const ctx1 = new Context(mockSock, rawMsg, { prefix: "!" });
  const res1 = await bot.plugins.dispatch("info", ctx1);
  assert.equal(res1.status, "ok", "Panggilan pertama harus sukses");

  // Panggilan kedua dari user yang sama dalam 5 detik
  const ctx2 = new Context(mockSock, rawMsg, { prefix: "!" });
  const res2 = await bot.plugins.dispatch("info", ctx2);
  assert.equal(res2.status, "stopped", "Panggilan kedua harus dihentikan oleh cooldown middleware");
  assert.equal(cooldownEmitted, true, "Event cooldown harus dipancarkan");

  console.log("  ✔ Cooldown correctly blocked repeated execution within 5s.");
}

// ── 5. TEST EXECUTION: COMMAND 'lokasi' (buttonLocation) ─────────────────────
{
  console.log("\n5. Testing Execution of 'lokasi' Command (buttonLocation)...");
  const bot = new Bot({ prefix: "!" });
  locationPlugin(bot);

  let capturedPayload = null;
  const mockSock = {
    user: { id: "6289999999@s.whatsapp.net" },
    sendMessage: async (jid, content) => {
      capturedPayload = content;
      return { key: { id: "btn_loc_id" } };
    },
  };

  const rawMsg = {
    key: { remoteJid: "userB@s.whatsapp.net", id: "msg_loc_1" },
    message: { conversation: "!lokasi" },
  };

  const ctx = new Context(mockSock, rawMsg, { prefix: "!" });
  const res = await bot.plugins.dispatch("lokasi", ctx);
  assert.equal(res.status, "ok", "Dispatch lokasi harus sukses");

  assert.ok(capturedPayload.buttonLocation, "Payload harus memiliki field buttonLocation");
  const bl = capturedPayload.buttonLocation;
  assert.equal(bl.text, "Kantor kami");
  assert.equal(bl.footer, "Raiden");
  assert.equal(bl.title, "Kantor Pusat");
  assert.equal(bl.address, "Jl. Contoh No. 1");
  assert.equal(bl.buttons.length, 2);
  assert.equal(bl.buttons[0].id, "rute");
  assert.equal(bl.buttons[1].type, "single_select");

  console.log("  ✔ Command 'lokasi' correctly sent buttonLocation payload.");
}

console.log("\n🎉 ALL PLUGIN FORMAT TESTS PASSED SUCCESSFULLY! 🚀\n");
