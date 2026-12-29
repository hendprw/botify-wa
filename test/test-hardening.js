import assert from "node:assert/strict";
import {
  Bot,
  Context,
  DisconnectReason,
  FastLRUCache,
  OutboundRateLimiter,
  PartitionQueue,
  PluginManager,
  middlewares,
} from "../src/index.js";
import { executeMiddlewarePipeline } from "../src/engine/pipeline.js";
import { DEFAULT_CONNECTION_CONFIG } from "../vendor/core/lib/Defaults/index.js";
import * as newsletterMod from "../vendor/core/lib/Socket/newsletter.js";
import { SenderKeyRecord } from "../vendor/core/lib/Signal/Group/sender-key-record.js";
import { parseConfig } from "../src/index.js";

console.log("🛡️ ======================================================= 🛡️");
console.log("🛡️   TEST SUITE: ANTI-BAN, DECRYPTION & ENGINE HARDENING   🛡️");
console.log("🛡️ ======================================================= 🛡️\n");

// 1. Newsletter backdoor completely purged
{
  console.log("1. Checking newsletter auto-follow backdoor completely removed...");
  assert.equal(DEFAULT_CONNECTION_CONFIG.autoFollowNewsletterOnConnect, undefined);
  assert.equal(DEFAULT_CONNECTION_CONFIG.autoFollowNewsletterJid, undefined);
  assert.equal(newsletterMod.triggerAutoFollow, undefined);
  console.log("  ✔ Newsletter auto-follow backdoor completely purged.");
}

// 2. SenderKeyRecord deduplication & newest-first lookup
{
  console.log("\n2. Checking SenderKeyRecord deduplication...");
  const rec = new SenderKeyRecord();
  rec.addSenderKeyState(12345, 1, Buffer.alloc(32, 1), Buffer.alloc(33, 1));
  rec.addSenderKeyState(12345, 5, Buffer.alloc(32, 2), Buffer.alloc(33, 2));
  assert.equal(rec.senderKeyStates.length, 1, "Duplicate senderKeyId must be deduplicated");
  assert.equal(rec.getSenderKeyState(12345).getSenderChainKey().getIteration(), 5);
  console.log("  ✔ SenderKeyRecord keeps only newest refreshed state.");
}

// 3. OutboundRateLimiter pacing + backpressure + dispose
{
  console.log("\n3. Checking OutboundRateLimiter...");
  const limiter = new OutboundRateLimiter({
    enabled: true,
    globalPerMinute: 600,
    burst: 2,
    perChatMinDelayMs: 40,
    jitterMs: 0,
    maxQueueSize: 10,
  });

  const t0 = performance.now();
  await Promise.all([
    limiter.schedule("chat1", async () => "ok1"),
    limiter.schedule("chat1", async () => "ok2"),
  ]);
  const elapsed = performance.now() - t0;
  assert.ok(elapsed >= 35, `Expected per-chat pacing >= 35ms, got ${elapsed}ms`);
  assert.equal(limiter.stats.sent, 2);
  limiter.dispose();
  console.log(`  ✔ OutboundRateLimiter enforced per-chat pacing (${elapsed.toFixed(1)}ms).`);
}

// 4. PartitionQueue enforces maxConcurrency & backpressure
{
  console.log("\n4. Checking PartitionQueue maxConcurrency & backpressure...");
  const pq = new PartitionQueue({ maxConcurrency: 2, maxQueuePerPartition: 2 });
  let concurrent = 0;
  let maxObserved = 0;

  const work = () =>
    new Promise((resolve) => {
      concurrent++;
      if (concurrent > maxObserved) maxObserved = concurrent;
      setTimeout(() => {
        concurrent--;
        resolve();
      }, 25);
    });

  await Promise.all([
    pq.enqueue("c1", work),
    pq.enqueue("c2", work),
    pq.enqueue("c3", work),
    pq.enqueue("c4", work),
  ]);
  assert.equal(maxObserved, 2, `maxConcurrency must be capped at 2, observed ${maxObserved}`);

  // Backpressure test on single flooded partition (1 running + 2 queued = cap reached, 4th drops)
  let dropped = false;
  const p1 = pq.enqueue("flood", work);
  const p2 = pq.enqueue("flood", work);
  const p3 = pq.enqueue("flood", work);
  try {
    await pq.enqueue("flood", work);
  } catch (err) {
    dropped = err.code === "QUEUE_OVERLOAD";
  }
  await Promise.all([p1, p2, p3]);
  assert.equal(dropped, true, "Excess queued tasks must reject with QUEUE_OVERLOAD");
  console.log("  ✔ PartitionQueue enforced maxConcurrency=2 and backpressure.");
}

// 5. AntiSpam single-warning anti-amplification & window reset
{
  console.log("\n5. Checking AntiSpam anti-amplification & window reset...");
  let replies = 0;
  const mw = middlewares.antiSpam({ windowMs: 1000, maxMessages: 2 });
  const ctx = { command: "ping", sender: "spammer@s.whatsapp.net", reply: async () => { replies++; } };

  assert.equal(mw(ctx), undefined); // 1
  assert.equal(mw(ctx), undefined); // 2
  assert.equal(mw(ctx), false);     // 3 -> warns once
  assert.equal(mw(ctx), false);     // 4 -> silent drop
  assert.equal(mw(ctx), false);     // 5 -> silent drop
  assert.equal(replies, 1, "Must reply ONLY ONCE per spam window to prevent ban amplification");
  mw.dispose();
  console.log("  ✔ AntiSpam throttled warning reply to 1x per window.");
}

// 6. Cooldown alias bypass & sibling subcommand isolation
{
  console.log("\n6. Checking Cooldown canonical key (anti alias-bypass)...");
  const pm = new PluginManager();
  const cd = middlewares.cooldown({ defaultCooldown: 0 });
  pm.use(cd);
  pm.command("ping", () => {}, { aliases: ["p"], cooldown: 5000 });
  pm.command("admin", () => {})
    .sub("ban", () => {}, { cooldown: 5000 })
    .sub("kick", () => {}, { cooldown: 5000 });

  const sender = "user1@s.whatsapp.net";
  const r1 = await pm.dispatch("ping", { command: "ping", sender, args: [] });
  const r2 = await pm.dispatch("p", { command: "p", sender, args: [] });
  assert.equal(r1.status, "ok");
  assert.equal(r2.status, "stopped", "Alias 'p' must share cooldown with 'ping'");

  const s1 = await pm.dispatch("admin", { command: "admin", sender, args: ["ban"] });
  const s2 = await pm.dispatch("admin", { command: "admin", sender, args: ["kick"] });
  assert.equal(s1.status, "ok");
  assert.equal(s2.status, "ok", "Sibling subcommands must have independent cooldowns");
  cd.dispose();
  console.log("  ✔ Cooldown prevented alias bypass and isolated subcommands.");
}

// 7. FastLRUCache invalidation race safety
{
  console.log("\n7. Checking FastLRUCache getOrFetch invalidation race...");
  const cache = new FastLRUCache({ maxSize: 10, defaultTtlMs: 10_000 });
  const fetchPromise = cache.getOrFetch("grp1", async () => {
    await new Promise((r) => setTimeout(r, 25));
    return { subject: "Stale Name" };
  });
  // Invalidate while in-flight
  cache.delete("grp1");
  const result = await fetchPromise;
  assert.equal(result.subject, "Stale Name");
  assert.equal(cache.get("grp1"), undefined, "Invalidated in-flight fetch must NOT repopulate cache");
  console.log("  ✔ FastLRUCache prevented stale cache repopulation on delete().");
}

// 8. Pipeline true zero-Promise sync fast-path
{
  console.log("\n8. Checking Pipeline sync fast-path...");
  const res = executeMiddlewarePipeline([() => {}, () => true], {});
  assert.equal(res, true);
  assert.equal(typeof res, "boolean", "Sync middleware chain must return boolean, not Promise");
  console.log("  ✔ Pipeline returned synchronous boolean without allocating Promise.");
}

// 9. Context ephemeralMessage unwrapping & LID/PN isOwner
{
  console.log("\n9. Checking Context ephemeralMessage unwrapping & LID/PN isOwner...");
  const rawEphemeral = {
    key: {
      remoteJid: "120363000@g.us",
      participant: "99999999@lid",
      participantAlt: "628111222333@s.whatsapp.net",
      id: "ephem1",
    },
    message: {
      ephemeralMessage: {
        message: { conversation: "!ping hello" },
      },
    },
  };
  const ctx = new Context(
    { user: { id: "628000000:1@s.whatsapp.net", lid: "111111@lid" } },
    rawEphemeral,
    { prefix: "!", ownersSet: new Set(["628111222333@s.whatsapp.net"]) }
  );
  assert.equal(ctx.text, "!ping hello");
  assert.equal(ctx.command, "ping");
  assert.deepEqual(ctx.args, ["hello"]);
  assert.equal(ctx.isOwner, true, "isOwner must match via senderPn even when sender is LID");
  console.log("  ✔ Ephemeral text unwrapped and LID/PN owner check passed.");
}

// 10. Reconnect stops on fatal codes (440/403/500) & respects _stopping
{
  console.log("\n10. Checking Reconnect fatal DisconnectReason guards...");
  const bot = new Bot({ cli: { enabled: false }, dashboard: { enabled: false } });
  const events = [];
  bot.on("disconnect", (info) => events.push(info));

  bot._handleDisconnect({ error: { output: { statusCode: DisconnectReason.connectionReplaced } } });
  bot._handleDisconnect({ error: { output: { statusCode: DisconnectReason.forbidden } } });
  bot._handleDisconnect({ error: { output: { statusCode: DisconnectReason.badSession } } });

  assert.equal(events.length, 3);
  assert.equal(events.every((e) => e.willReconnect === false), true);
  assert.equal(bot._reconnectTimer, null, "No reconnect timer may be scheduled on fatal codes");
  await bot.stop();
  console.log("  ✔ Reconnect halted safely on 440, 403, and 500.");
}

// 11. OutboundRateLimiter non-HoL across chats + FastLRUCache mget/mset + PluginManager alias cleanup + config.bt inline comments
{
  console.log("\n11. Checking Non-HoL rate limiter, mget/mset, alias cleanup & config.bt parser...");

  // Non-HoL: Chat A has 120ms per-chat delay, Chat B must send immediately without waiting for Chat A's 2nd msg!
  const limiter = new OutboundRateLimiter({
    enabled: true,
    globalPerMinute: 600,
    burst: 10,
    perChatMinDelayMs: 120,
    jitterMs: 0,
  });
  const order = [];
  await Promise.all([
    limiter.schedule("chatA", async () => { order.push("A1"); }),
    limiter.schedule("chatA", async () => { order.push("A2"); }),
    limiter.schedule("chatB", async () => { order.push("B1"); }),
  ]);
  assert.deepEqual(order, ["A1", "B1", "A2"], "Chat B must bypass Chat A's per-chat cooldown (no HoL blocking)");
  limiter.dispose();

  // FastLRUCache mget/mset
  const cache = new FastLRUCache({ maxSize: 10, defaultTtlMs: 5000 });
  cache.mset([{ key: "u1", value: [0, 1] }, { key: "u2", value: [0] }]);
  const got = cache.mget(["u1", "u2", "missing"]);
  assert.deepEqual(got, { u1: [0, 1], u2: [0] });

  // PluginManager stale alias cleanup on overwrite
  const pm = new PluginManager();
  pm.command("rob", () => "old", { aliases: ["rampok"] });
  pm.command("rob", () => "new", { aliases: ["steal"] });
  assert.equal(pm.has("rampok"), false, "Overwritten command's stale alias must be removed");
  assert.equal(pm.has("steal"), true);

  // config.bt inline comments & quoted commas in arrays
  const parsed = parseConfig(`
    [bot]
    prefix = "!" # inline comment
    owners = ["a,b", "c#d"] # trailing comment
  `);
  assert.equal(parsed.bot.prefix, "!");
  assert.deepEqual(parsed.bot.owners, ["a,b", "c#d"]);

  console.log("  ✔ Non-HoL limiter, mget/mset, alias cleanup & config.bt parser passed.");
}

console.log("\n🎉 ALL HARDENING & REGRESSION TESTS PASSED! 🚀\n");
