import { fastTokenizeCommand } from "../src/engine/tokenizer.js";
import { normalizeJid, detectChatType } from "../src/context/jid-utils.js";
import { PluginManager } from "../src/PluginManager.js";
import { PartitionQueue } from "../src/engine/partition-queue.js";

console.log("⚡ ======================================================= ⚡");
console.log("⚡           BOTIFY PERFORMANCE BENCHMARK SUITE          ⚡");
console.log("⚡ ======================================================= ⚡\n");

// Helper to benchmark ops/sec
function benchmark(name, fn, iterations = 200_000) {
  // Warm up V8 JIT
  for (let i = 0; i < 5_000; i++) fn();

  const startMem = process.memoryUsage().heapUsed;
  const start = performance.now();
  for (let i = 0; i < iterations; i++) {
    fn();
  }
  const duration = performance.now() - start;
  const endMem = process.memoryUsage().heapUsed;

  const opsPerSec = Math.round((iterations / duration) * 1000);
  const memDeltaKB = Math.round((endMem - startMem) / 1024);

  console.log(`[${name}]`);
  console.log(`  Iterations:  ${iterations.toLocaleString()}`);
  console.log(`  Duration:    ${duration.toFixed(2)} ms`);
  console.log(`  Throughput:  ${opsPerSec.toLocaleString()} ops/sec`);
  console.log(`  Heap Delta:  ${memDeltaKB >= 0 ? "+" : ""}${memDeltaKB} KB\n`);
  return { opsPerSec, duration };
}

// ── 1. COMMAND PARSER: REGEX SPLIT VS LOOP-UNROLLED TOKENIZER ───────────────
const sampleText = "!ai generate image with photorealistic style 4k resolution";
const prefix = "!";

// Legacy regex approach
function legacyParseCommand(text, prefix) {
  if (!text || !text.startsWith(prefix)) return { command: null, args: [] };
  const [command, ...args] = text.slice(prefix.length).trim().split(/\s+/);
  return { command: command?.toLowerCase() ?? null, args };
}

console.log("--- 1. Command Parsing & Tokenization Benchmark ---");
const legacyTokenRes = benchmark("Legacy RegExp Split (.split(/\\s+/))", () => {
  legacyParseCommand(sampleText, prefix);
});

const optimizedTokenRes = benchmark("Optimized Loop-Unrolled LUT Tokenizer", () => {
  fastTokenizeCommand(sampleText, prefix);
});

const tokenSpeedup = (optimizedTokenRes.opsPerSec / legacyTokenRes.opsPerSec).toFixed(2);
console.log(`🚀 Tokenizer Speedup: ${tokenSpeedup}x faster!\n`);

// ── 2. JID NORMALIZATION: REGEX VS INLINED INDEX SLICING ────────────────────
const sampleJid = "628123456789:12@s.whatsapp.net";

function legacyNormalizeJid(jid) {
  if (!jid) return null;
  return jid.replace(/:\d+(?=@)/, "");
}

console.log("--- 2. JID Normalization Benchmark ---");
const legacyJidRes = benchmark("Legacy RegExp replace(/\\:\\d+(?=@)/)", () => {
  legacyNormalizeJid(sampleJid);
});

const optimizedJidRes = benchmark("Optimized Inlined Index Slice", () => {
  normalizeJid(sampleJid);
});

const jidSpeedup = (optimizedJidRes.opsPerSec / legacyJidRes.opsPerSec).toFixed(2);
console.log(`🚀 JID Normalization Speedup: ${jidSpeedup}x faster!\n`);

// ── 3. PLUGIN LISTING: O(N^2) SEARCH VS O(N) DIRECT INDEX ───────────────────
console.log("--- 3. PluginManager list() Benchmark (50 commands with aliases) ---");

// Build a plugin manager with 50 commands
const pm = new PluginManager();
for (let i = 0; i < 50; i++) {
  pm.command(`cmd${i}`, () => {}, {
    aliases: [`c${i}_a`, `c${i}_b`],
    category: `Category_${i % 5}`,
    description: `Sample command ${i}`,
  });
}

// Legacy quadratic list implementation
function legacyList(commands) {
  const seen = new Set();
  const out = [];
  for (const [key, entry] of commands.entries()) {
    if (seen.has(entry)) continue;
    seen.add(entry);
    const aliases = [...commands.entries()]
      .filter(([k, v]) => v === entry && k !== key)
      .map(([k]) => k);
    out.push({
      name: key,
      aliases,
      description: entry.description,
      category: entry.category,
      cooldown: entry.cooldown,
      owner: entry.owner,
      admin: entry.admin,
    });
  }
  return out;
}

const legacyListRes = benchmark("Legacy O(N^2) Command Listing", () => {
  legacyList(pm.commands);
}, 20_000);

const optimizedListRes = benchmark("Optimized O(N) Direct Indexed Listing", () => {
  pm.list();
}, 20_000);

const listSpeedup = (optimizedListRes.opsPerSec / legacyListRes.opsPerSec).toFixed(2);
console.log(`🚀 Command Listing Speedup: ${listSpeedup}x faster!\n`);

// ── 4. FLYNN'S TAXONOMY: SISD SEQUENTIAL VS MIMD PARALLEL QUEUE ─────────────
console.log("--- 4. Flynn's Taxonomy: SISD Blocking vs MIMD Partition Queue ---");

async function runMimdBenchmark() {
  const CHAT_COUNT = 5;
  const MSG_PER_CHAT = 3;
  const SIMULATED_LATENCY_MS = 25; // simulate external API or media processing

  // 1. SISD Sequential Execution
  const sisdStart = performance.now();
  for (let c = 0; c < CHAT_COUNT; c++) {
    for (let m = 0; m < MSG_PER_CHAT; m++) {
      await new Promise((r) => setTimeout(r, SIMULATED_LATENCY_MS));
    }
  }
  const sisdDuration = performance.now() - sisdStart;

  // 2. MIMD Concurrent Partition Queue
  const queue = new PartitionQueue({ maxConcurrency: 16 });
  const mimdStart = performance.now();
  const tasks = [];

  for (let c = 0; c < CHAT_COUNT; c++) {
    const chatKey = `chat_${c}`;
    for (let m = 0; m < MSG_PER_CHAT; m++) {
      tasks.push(
        queue.enqueue(chatKey, async () => {
          await new Promise((r) => setTimeout(r, SIMULATED_LATENCY_MS));
        })
      );
    }
  }

  await Promise.all(tasks);
  const mimdDuration = performance.now() - mimdStart;

  console.log(`  SISD (Sequential):        ${sisdDuration.toFixed(2)} ms (Total time for 15 messages)`);
  console.log(`  MIMD (Parallel Partition): ${mimdDuration.toFixed(2)} ms (Chats run concurrently)`);
  console.log(`🚀 MIMD Throughput Gain:    ${(sisdDuration / mimdDuration).toFixed(2)}x faster under multi-chat load!\n`);
}

await runMimdBenchmark();
console.log("⚡ Benchmark complete! ⚡");
