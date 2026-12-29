import assert from "node:assert/strict";
import {
  Bot,
  Context,
  PluginManager,
  FastLRUCache,
  PartitionQueue,
  middlewares,
} from "../src/index.js";
import {
  fastTokenizeCommand,
  fastTokenizeNativeFlow,
} from "../src/engine/tokenizer.js";
import {
  isLid,
  isPn,
  detectChatType,
  normalizeJid,
} from "../src/context/jid-utils.js";
import { executeMiddlewarePipeline } from "../src/engine/pipeline.js";
import { packMessageFlags, hasFlag, FLAG_IS_GROUP, FLAG_IS_OWNER } from "../src/engine/bitmask-flags.js";

console.log("🚀 Starting verification tests for Botify optimizations...\n");

// 1. Tokenizer & Command Parsing Tests
{
  console.log("Checking Tokenizer & Command Parsing...");
  const t1 = fastTokenizeCommand("!ping", "!");
  assert.equal(t1.command, "ping");
  assert.deepEqual(t1.args, []);

  const t2 = fastTokenizeCommand("!ping   arg1   arg2  arg3", "!");
  assert.equal(t2.command, "ping");
  assert.deepEqual(t2.args, ["arg1", "arg2", "arg3"]);

  const t3 = fastTokenizeCommand("!  hello  world  ", "!");
  assert.equal(t3.command, "hello");
  assert.deepEqual(t3.args, ["world"]);

  const t4 = fastTokenizeCommand("random text without prefix", "!");
  assert.equal(t4.command, null);
  assert.deepEqual(t4.args, []);

  const t5 = fastTokenizeCommand("", "!");
  assert.equal(t5.command, null);

  const t6 = fastTokenizeCommand("!ADMIN BAN 123", "!");
  assert.equal(t6.command, "admin");
  assert.deepEqual(t6.args, ["BAN", "123"]);

  // Multi-char prefix test
  const t7 = fastTokenizeCommand("bot:help me please", "bot:");
  assert.equal(t7.command, "help");
  assert.deepEqual(t7.args, ["me", "please"]);

  // Native flow command test
  const nf1 = fastTokenizeNativeFlow("!btn_click opt1 opt2", "!");
  assert.equal(nf1.command, "btn_click");
  assert.deepEqual(nf1.args, ["opt1", "opt2"]);

  const nf2 = fastTokenizeNativeFlow("raw_id param", "!");
  assert.equal(nf2.command, "raw_id");
  assert.deepEqual(nf2.args, ["param"]);

  console.log("  ✔ Tokenizer & Command Parsing passed.");
}

// 2. JID Utils & Chat Detection Tests
{
  console.log("Checking JID Utils & Chat Classification...");
  assert.equal(isLid("123456789@lid"), true);
  assert.equal(isLid("123456789@s.whatsapp.net"), false);

  assert.equal(isPn("628123456789@s.whatsapp.net"), true);
  assert.equal(isPn("628123456789@lid"), false);

  assert.equal(detectChatType("123456-789@g.us"), "group");
  assert.equal(detectChatType("123456@newsletter"), "channel");
  assert.equal(detectChatType("status@broadcast"), "broadcast");
  assert.equal(detectChatType("628123456789@s.whatsapp.net"), "private");

  assert.equal(normalizeJid("628123456:15@s.whatsapp.net"), "628123456@s.whatsapp.net");
  assert.equal(normalizeJid("628123456@s.whatsapp.net"), "628123456@s.whatsapp.net");
  assert.equal(normalizeJid(null), null);

  console.log("  ✔ JID Utils passed.");
}

// 3. Bitmask Flags Tests (Vectorized flags)
{
  console.log("Checking SIMD/Bitmask Flags...");
  const flags = packMessageFlags({ isGroup: true, isOwner: true, isMedia: false });
  assert.equal(hasFlag(flags, FLAG_IS_GROUP), true);
  assert.equal(hasFlag(flags, FLAG_IS_OWNER), true);
  assert.equal(hasFlag(flags, 1 << 2), false); // isMedia

  console.log("  ✔ SIMD/Bitmask Flags passed.");
}

// 4. PluginManager O(N) Listing & Subcommands Tests
{
  console.log("Checking PluginManager & Command Indexer...");
  const pm = new PluginManager();

  let pingCalled = false;
  pm.command("ping", () => { pingCalled = true; }, {
    aliases: ["p", "pong"],
    description: "Check bot latency",
    category: "General",
  });

  let banCalled = false;
  let kickCalled = false;
  pm.command("admin", () => {}, { category: "Moderation" })
    .sub("ban", (ctx) => { banCalled = ctx.args[0]; }, { description: "Ban user" })
    .sub("kick", () => { kickCalled = true; }, { aliases: ["k"] });

  // List verification
  const list = pm.list();
  assert.equal(list.length, 2);
  assert.equal(list[0].name, "ping");
  assert.deepEqual(list[0].aliases, ["p", "pong"]);
  assert.equal(list[0].category, "General");

  assert.equal(list[1].name, "admin");
  assert.equal(list[1].subcommands.length, 2);
  assert.equal(list[1].subcommands[0].name, "ban");
  assert.equal(list[1].subcommands[1].name, "kick");
  assert.deepEqual(list[1].subcommands[1].aliases, ["k"]);

  // Category grouping verification
  const byCat = pm.listByCategory();
  assert.equal(byCat.has("General"), true);
  assert.equal(byCat.has("Moderation"), true);
  assert.equal(byCat.get("General").length, 1);
  assert.equal(byCat.get("Moderation").length, 1);

  // Dispatch tests
  const fakeCtx = { args: [] };
  const r1 = await pm.dispatch("p", fakeCtx);
  assert.equal(r1.status, "ok");
  assert.equal(pingCalled, true);

  const subCtx = { args: ["ban", "@user123"] };
  const r2 = await pm.dispatch("admin", subCtx);
  assert.equal(r2.status, "ok");
  assert.equal(banCalled, "@user123");

  console.log("  ✔ PluginManager passed.");
}

// 5. MISD Middleware Pipeline Tests
{
  console.log("Checking MISD Middleware Pipeline...");
  const pipeline = [
    (ctx) => { ctx.step1 = true; },
    async (ctx) => { ctx.step2 = true; },
    (ctx) => { ctx.step3 = true; return true; },
  ];

  const testCtx = {};
  const ok = await executeMiddlewarePipeline(pipeline, testCtx);
  assert.equal(ok, true);
  assert.equal(testCtx.step1, true);
  assert.equal(testCtx.step2, true);
  assert.equal(testCtx.step3, true);

  // Pipeline stop test
  const stopPipeline = [
    (ctx) => { ctx.first = true; },
    (ctx) => false, // deny
    (ctx) => { ctx.never = true; },
  ];
  const stopCtx = {};
  const stopped = await executeMiddlewarePipeline(stopPipeline, stopCtx);
  assert.equal(stopped, false);
  assert.equal(stopCtx.first, true);
  assert.equal(stopCtx.never, undefined);

  console.log("  ✔ MISD Middleware Pipeline passed.");
}

// 6. FastLRUCache & In-Flight Promise Coalescing Tests
{
  console.log("Checking FastLRUCache...");
  const cache = new FastLRUCache({ maxSize: 3, defaultTtlMs: 1000 });

  cache.set("a", 1);
  cache.set("b", 2);
  cache.set("c", 3);
  assert.equal(cache.get("a"), 1);

  // 'd' should evict 'b' (since 'a' was touched recently)
  cache.set("d", 4);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  assert.equal(cache.get("d"), 4);

  // Promise coalescing test
  let fetchCallCount = 0;
  const slowFetch = async () => {
    fetchCallCount++;
    await new Promise((r) => setTimeout(r, 20));
    return { name: "Community Group" };
  };

  const [res1, res2, res3] = await Promise.all([
    cache.getOrFetch("grp1", slowFetch),
    cache.getOrFetch("grp1", slowFetch),
    cache.getOrFetch("grp1", slowFetch),
  ]);

  assert.equal(fetchCallCount, 1); // Only 1 network fetch took place!
  assert.equal(res1.name, "Community Group");
  assert.equal(res2.name, "Community Group");
  assert.equal(res3.name, "Community Group");

  console.log("  ✔ FastLRUCache & Promise coalescing passed.");
}

// 7. MIMD PartitionQueue Concurrency & Ordering Tests
{
  console.log("Checking MIMD PartitionQueue...");
  const queue = new PartitionQueue({ maxConcurrency: 10 });
  const events = [];

  // Chat A task 1 (slow)
  const a1 = queue.enqueue("chatA", async () => {
    await new Promise((r) => setTimeout(r, 40));
    events.push("chatA-1");
  });

  // Chat A task 2 (fast, must wait for chatA-1)
  const a2 = queue.enqueue("chatA", async () => {
    events.push("chatA-2");
  });

  // Chat B task 1 (fast, must NOT wait for chatA-1!)
  const b1 = queue.enqueue("chatB", async () => {
    await new Promise((r) => setTimeout(r, 10));
    events.push("chatB-1");
  });

  await Promise.all([a1, a2, b1]);

  // Notice chatB-1 finishes before chatA-1 and chatA-2!
  assert.equal(events[0], "chatB-1");
  assert.equal(events[1], "chatA-1");
  assert.equal(events[2], "chatA-2");

  console.log("  ✔ MIMD PartitionQueue passed.");
}

// 8. AntiSpam & Cooldown Middleware Tests
{
  console.log("Checking AntiSpam & Cooldown Middlewares...");
  const antiSpamMw = middlewares.antiSpam({ windowMs: 1000, maxMessages: 2 });
  const fakeMsgCtx = { command: "test", sender: "userA", reply: async () => {} };

  assert.equal(antiSpamMw(fakeMsgCtx), undefined); // 1st message -> OK
  assert.equal(antiSpamMw(fakeMsgCtx), undefined); // 2nd message -> OK
  assert.equal(antiSpamMw(fakeMsgCtx), false);     // 3rd message -> Denied

  const cooldownMw = middlewares.cooldown({ defaultCooldown: 500 });
  const cdCtx = { command: "ping", sender: "userB", _commandEntry: { cooldown: 200 } };
  assert.equal(cooldownMw(cdCtx), undefined); // 1st time -> OK
  assert.equal(cooldownMw(cdCtx), false);     // 2nd time immediately -> Denied

  console.log("  ✔ AntiSpam & Cooldown Middlewares passed.");
}

// 9. ButtonLocation & WAProto ButtonsMessage Tests
{
  console.log("Checking ButtonLocation & WAProto ButtonsMessage...");
  const { generateWAMessageContent } = await import("../vendor/core/lib/Utils/messages.js");
  const thumbBuf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

  const content = {
    buttonLocation: {
      text: "Kantor kami",
      footer: "Raiden",
      title: "Kantor Pusat",
      address: "Jl. Contoh No. 1",
      thumbnail: thumbBuf,
      buttons: [
        { id: "rute", text: "Rute" },
        { id: "menu", text: "Menu", type: "single_select", params: { title: "Menu", sections: [] } },
      ],
    },
  };

  const generated = await generateWAMessageContent(content, {});
  assert.ok(generated.buttonsMessage, "buttonsMessage must be generated");
  assert.equal(generated.buttonsMessage.headerType, 6);
  assert.equal(generated.buttonsMessage.locationMessage.name, "Kantor Pusat");
  assert.equal(generated.buttonsMessage.buttons.length, 2);
  assert.equal(generated.buttonsMessage.buttons[1].nativeFlowInfo.name, "single_select");

  console.log("  ✔ ButtonLocation & WAProto ButtonsMessage passed.");
}

console.log("\n🎉 ALL TESTS PASSED SUCCESSFULLY! 🚀");
