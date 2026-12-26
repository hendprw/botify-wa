<div align="center">

# Botify (`botify-wa`)

**High-Performance, Production-Hardened WhatsApp Multi-Device Bot Framework for Node.js**

*Bounded Per-Chat Concurrency · Outbound Rate Limiting · Interactive Terminal CLI · Real-Time Web Dashboard*

[![npm version](https://img.shields.io/npm/v/botify-wa?style=flat-square&color=2563eb&label=npm)](https://www.npmjs.com/package/botify-wa)
[![npm downloads](https://img.shields.io/npm/dm/botify-wa?style=flat-square&color=475569)](https://www.npmjs.com/package/botify-wa)
[![node](https://img.shields.io/node/v/botify-wa?style=flat-square&color=0f766e)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-16a34a?style=flat-square)](./LICENSE)

[Key Features](#key-features) • [Installation](#installation) • [Quick Start](#quick-start) • [CLI & Web Dashboard](#cli--web-dashboard) • [Runtime & Anti-Ban Architecture](#runtime--anti-ban-architecture) • [Configuration](#configuration-configbt) • [API Reference](#api-reference)

</div>

---

## Overview

**Botify (`botify-wa`)** is a lightweight, production-hardened WhatsApp multi-device bot framework for Node.js (`>=20`). Its WhatsApp protocol core is audited and vendored directly inside `vendor/core/` with atomic session storage, ref-counted file locks, and hardened LID/SenderKey group decryption, paired with a modular plugin API engineered for high throughput and account stability.

---

## Key Features

- **Bounded Per-Chat Concurrency Engine** — Dispatches independent chats concurrently up to a configurable concurrency cap while preserving strict FIFO ordering per chat, O(1) head-index dequeue, backpressure limits, and per-task execution timeouts.
- **Anti-Ban Outbound Rate Limiter** — Global token bucket, non-HoL per-chat pacing with randomized jitter, bounded outbound queue, and automatic circuit breaker on consecutive socket failures.
- **Zero-Allocation Hot Paths** — Zero-Promise synchronous middleware fast-path, loop-unrolled ASCII/NBSP look-up table command tokenizer, O(1) doubly-linked `FastLRUCache` with in-flight Promise coalescing, and O(N) indexed command registry.
- **Hardened Signal & LID Group Decryption** — Participant-targeted group retry receipts, SKDM-before-`skmsg` stanza ordering, local LID↔PN sender-key fallback, deduplicated `SenderKeyRecord`, `makeCacheableSignalKeyStore`, and atomic ref-counted session file I/O.
- **Session & IQ Storm Protection** — Persistent `cachedGroupMetadata`, `mediaCache`, `msgRetryCounterCache`, `userDevicesCache`, and `getMessage` stores across reconnects; fatal disconnect guards (`401/403/411/440/500`); stale offline backlog filtering; and anti-amplification throttling on middleware warnings.
- **Interactive Terminal CLI & Real-Time Web Dashboard** — Built-in non-blocking terminal REPL (`/status`, `/plugins`, `/logs`, `/qr`, `/restart`, `/quit`) plus a zero-dependency HTTP + Server-Sent Events (SSE) Web GUI featuring live SVG QR pairing, memory/queue telemetry, streaming logs, command explorer, and Quick Send Studio.
- **Modular Plugin & Rich Messaging API** — Recursive auto-loader (`loadPlugins`), nested `.sub()` commands with inherited permission/cooldown gates, LID/PN-aware `Context` & `Quoted` helpers, and 25+ sending methods including `sendButtonLocation`, interactive buttons, list menus, albums, rich tables/code blocks, and sticker packs.

---

## Installation

```bash
npm install botify-wa
```

Or scaffold a complete project from the built-in templates:

```bash
npx botify-wa build my-bot
cd my-bot
npm install
npm start
```

### Optional Media Peer Dependencies

Install only if you need image thumbnail resizing, WebP stickers, or link previews:

```bash
npm install sharp        # recommended for fast thumbnails & sticker packs
npm install jimp         # pure-JS fallback image processor
npm install link-preview-js
```

---

## Quick Start

```js
import { Bot, loadPlugins } from "botify-wa";

const bot = new Bot({
  prefix: "!",
  cli: {
    enabled: true,
    interactive: true,
  },
  dashboard: {
    enabled: true,       // Web GUI at http://127.0.0.1:3000
    port: 3000,
    host: "127.0.0.1",
  },
});

bot.command("ping", async (ctx) => {
  await ctx.reply("Pong! Botify is online.");
}, {
  category: "General",
  description: "Check bot responsiveness",
  cooldown: 3_000,
});

bot.command("office", async (ctx) => {
  await ctx.sendButtonLocation({
    text: "Visit our headquarters",
    footer: "Botify WA",
    title: "Main Office",
    address: "123 Innovation Way",
    thumbnail: "https://placehold.co/600x400.jpg",
    buttons: [
      { id: "route", text: "Directions" },
      {
        id: "menu",
        text: "Services",
        type: "single_select",
        params: { title: "Choose a service", sections: [] },
      },
    ],
  });
}, { category: "General", description: "Send location card with interactive buttons" });

// Optionally load all plugins recursively from ./plugins
// await loadPlugins(bot, "./plugins", { recursive: true });

await bot.start();
```

Scan the QR code in your terminal or open `http://127.0.0.1:3000` in your browser to pair.

---

## CLI & Web Dashboard

### Interactive Terminal Commands

While the bot is running in a TTY, type slash commands directly into the prompt (incoming logs render cleanly without interrupting your input):

| Command | Description |
|---|---|
| `/help` | List all available CLI commands |
| `/status` | Live connection status, uptime, message/command counters, active queues, LRU cache size & memory usage |
| `/plugins` | Display all registered bot commands grouped by category |
| `/logs` | View the 12 most recent activity logs |
| `/qr` | Re-render the active WhatsApp pairing QR code in terminal |
| `/dashboard` | Display the live Web Dashboard URL |
| `/restart` | Gracefully reconnect the WhatsApp socket |
| `/clear` | Clear terminal and redraw the session header |
| `/quit` | Gracefully shut down socket, timers, CLI, and Web Dashboard |

### CLI Tool

```bash
npx botify-wa build <bot-name>    # Scaffold a new bot project from templates
npx botify-wa start [--port 3000] # Start current workspace with CLI + Web GUI
npx botify-wa version             # Print installed framework version
npx botify-wa help                # Show CLI usage
```

### Web Dashboard (`/`, `/api/status`, `/api/commands`, `/api/logs`, `/api/events`)

When `dashboard.enabled = true`, Botify starts a lightweight HTTP + SSE server providing:

- **Live SVG QR Pairing** — Renders the pairing QR automatically when unauthenticated and hides it upon connection.
- **Runtime Telemetry** — Incoming messages, executed commands, error count, active partition queues, cached groups, and Heap/RSS memory.
- **Live Activity Console** — Real-time log stream with level filtering (`All`, `Commands`, `Events`, `Info`, `Errors`) and search.
- **Command Explorer** — Grouped overview of registered commands, aliases, sub-commands, cooldowns, and permission flags.
- **Quick Send Studio** — Send test plain-text or `buttonLocation` messages directly through the live rate-limited socket.

---

## Runtime & Anti-Ban Architecture

```text
Incoming Upsert ─► Stale Age & Dedup Filter ─► Bounded PartitionQueue (parallel across chats, FIFO per chat)
                                                          │
                                                          ▼
                                       Zero-Promise Sync/Async Middleware Chain
                                    (Logger → AntiSpam → Permission → Cooldown)
                                                          │
                                                          ▼
                                                   Command Handler
                                                          │
                                                          ▼
                             Non-HoL OutboundRateLimiter (Token Bucket + Per-Chat Jitter + Circuit Breaker)
```

| Layer | Implementation Details |
|---|---|
| **Outbound Pacing** | Global token bucket (`35/min`, burst `6`), non-HoL per-chat spacing (`550ms` + `0–350ms` random jitter), bounded queue (`200`), and automatic circuit breaker on consecutive send errors. |
| **Socket & Cache Hardening** | Persistent `cachedGroupMetadata`, `mediaCache`, `msgRetryCounterCache`, `userDevicesCache`, `getMessage`, and `makeCacheableSignalKeyStore` prevent group metadata IQ storms and disk I/O contention. |
| **Safe Reconnects** | Halts permanently on non-recoverable codes (`401 loggedOut`, `403 forbidden`, `411 multideviceMismatch`, `440 connectionReplaced`, `500 badSession`), fast-restarts on `515 restartRequired`, and applies ±25% jitter to exponential backoff. |
| **Anti-Amplification** | `antiSpam`, `cooldown`, and `permission` throttle denied-warning replies per sender so spammers cannot trigger outbound reply floods. |
| **Low-Overhead Core** | 4x loop-unrolled ASCII/NBSP LUT tokenizer (`src/engine/tokenizer.js`), O(1) doubly-linked `FastLRUCache` with in-flight Promise coalescing, O(N) indexed `PluginManager`, and ref-counted auth file locks. |

---

## Plugin System

Place `.js` files inside `./plugins/` and load them with `await loadPlugins(bot, "./plugins", { recursive: true })`:

```js
// plugins/info.js
export default function (bot) {
  bot.command("info", async (ctx) => {
    const chat = await ctx.describeChat();
    const lines = [
      `*Sender:* ${ctx.pushName}`,
      `*Number:* ${ctx.senderNumber}`,
      `*Chat:* ${chat}`,
      `*Prefix:* ${bot.options.prefix}`,
    ];
    if (ctx.args.length) lines.push(`*Args:* ${ctx.args.join(", ")}`);
    await ctx.reply(lines.join("\n"));
  }, {
    category: "General",
    description: "Display sender and chat info",
    cooldown: 5_000,
  });
}
```

### Nested Sub-Commands

`bot.command()` returns a `CommandBuilder` supporting fluent `.sub()` chaining with inherited `owner`, `admin`, and `cooldown` options:

```js
bot.command("admin", async (ctx) => {
  await ctx.reply("Usage: !admin ban @user | !admin kick @user");
}, { category: "Admin", admin: true })
  .sub("ban",  async (ctx) => { /* ctx.args shifted past "ban" */ }, { description: "Ban member" })
  .sub("kick", async (ctx) => { /* inherits admin: true */ }, { description: "Kick member", cooldown: 10_000 });
```

---

## Configuration (`config.bt`)

Create a `config.bt` file in your project root. Programmatic options passed to `new Bot({...})` always override file settings.

```ini
[bot]
prefix              = "!"
session_path        = "./session"
log_level           = "error"
print_qr            = true
concurrency         = 16
ignore_old_messages = true
max_message_age_sec = 60
ignore_from_me      = false
owners              = []   # e.g. ["628XXXXXXXXXX@s.whatsapp.net"]

[reconnect]
base_delay   = 1000
max_delay    = 30000
max_attempts = 12

[rate_limit]
enabled               = true
global_per_minute     = 35
burst                 = 6
per_chat_min_delay_ms = 550
jitter_ms             = 350
max_queue_size        = 200

[cooldown]
default = 0
# message = "Please wait before using this command again."

[anti_spam]
enabled      = true
window_ms    = 5000
max_messages = 6
# message = "Slow down! You are sending commands too fast."

[permission]
# owner_message = "This command is owner-only."
# admin_message = "This command is for group admins only."

[logger]
enabled = true
show_pn = true

[cli]
enabled        = true
interactive    = true
clear_on_start = false

[dashboard]
enabled = true
port    = 3000
host    = "127.0.0.1"
```

---

## API Reference

### `Bot` Methods & Events

| Method | Description |
|---|---|
| `bot.command(name, handler, opts?)` | Register a command (`aliases`, `description`, `category`, `cooldown`, `owner`, `admin`). Returns `CommandBuilder`. |
| `bot.use(fn)` | Register middleware running after built-in middlewares (`return false` stops dispatch). |
| `bot.on(event, fn)` / `bot.off(event, fn)` | Subscribe/unsubscribe to `"ready"`, `"message"`, `"disconnect"`, `"unknownCommand"`, `"cooldown"`, `"noPermission"`, `"qr"`. |
| `bot.onError(fn)` | Global error handler `(error, ctx) => void`. |
| `bot.log(level, message)` | Emit a structured log entry to both CLI and Web Dashboard. |
| `bot.start()` / `bot.stop()` | Connect or gracefully shut down socket, timers, CLI, and Web Dashboard. |
| `bot.getStatusSnapshot()` | Returns live telemetry JSON (status, uptime, stats, memory, active queues, LRU cache). |

### `Context` Properties & Helpers

- **Identity & Chat**: `ctx.from`, `ctx.sender`, `ctx.senderLid`, `ctx.senderPn`, `ctx.senderNumber`, `ctx.pushName`, `ctx.botJid`, `ctx.botLid`, `ctx.chatType` (`"group" | "channel" | "broadcast" | "private"`), `ctx.isGroup`, `ctx.isOwner`, `ctx.fromMe`, `ctx.id`, `ctx.timestamp`.
- **Content & Parsing**: `ctx.type`, `ctx.text`, `ctx.command`, `ctx.subcommand`, `ctx.args`, `ctx.mentions`, `ctx.isMentioned(jid)`, `ctx.quoted` (`Quoted`), `ctx.repliedToBot`, `ctx.isMedia`, `ctx.mimetype`, `ctx.caption`, `ctx.fileName`, `ctx.isPtt`, `ctx.isViewOnce`, `ctx.isForwarded`, `ctx.forwardingScore`, `ctx.location`, `ctx.contact`, `ctx.contacts`, `ctx.poll`, `ctx.buttonReply`, `ctx.listReply`, `ctx.protocol`.
- **Sending**: `ctx.reply()`, `ctx.send()`, `ctx.sendCard()`, `ctx.sendImage()`, `ctx.sendVideo()`, `ctx.sendAudio()`, `ctx.sendDocument()`, `ctx.sendSticker()`, `ctx.sendStickerPack()`, `ctx.sendAlbum()`, `ctx.sendContact()`, `ctx.sendLocation()`, `ctx.sendPoll()`, `ctx.sendButtons()`, `ctx.sendButtonLocation()`, `ctx.sendListMenu()`, `ctx.sendTable()` / `sendTableV2()`, `ctx.sendRichList()`, `ctx.sendCodeBlock()` / `sendCodeBlockV2()`, `ctx.sendLink()` / `sendLinkV2()`, `ctx.sendRichMessage()`, `ctx.sendPayment()`, `ctx.sendEvent()`, `ctx.sendPollResult()`, `ctx.sendProduct()`, `ctx.sendStatusMention()`.
- **Media & Actions**: `ctx.download({ asStream? })`, `ctx.saveMedia(path)`, `ctx.react(emoji)`, `ctx.removeReaction()`, `ctx.edit(text)`, `ctx.editMessage(target, content)`, `ctx.delete()`, `ctx.deleteMessage(target?)`, `ctx.pin(sec?)`, `ctx.unpin()`, `ctx.star(bool?)`, `ctx.forward(jid)`.
- **Group Helpers (LRU-Cached & LID-Aware)**: `ctx.isGroupAdmin()`, `ctx.isBotAdmin()`, `ctx.groupAdmins()`, `ctx.getGroupName()`, `ctx.describeChat()`.

### Exported Primitives

```js
import {
  Bot, Context, Quoted, PluginManager, loadPlugins,
  FastLRUCache, PartitionQueue, OutboundRateLimiter,
  BotifyCLI, WebDashboard, qrToSvg,
  middlewares, downloadMedia, saveMedia, resolveThumbnail,
} from "botify-wa";
```

---

## Testing & Benchmarks

```bash
npm test       # Run unit, plugin, CLI/Dashboard & anti-ban hardening test suites
npm run bench  # Run tokenizer, JID, PluginManager & concurrency benchmarks
```

---

## License & Disclaimer

MIT License — see [LICENSE](./LICENSE). Vendored protocol code in `vendor/core/` retains its original notices in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

> **Disclaimer:** Use responsibly and in accordance with WhatsApp's Terms of Service. This project is not affiliated with, endorsed by, or connected to WhatsApp LLC or Meta Platforms, Inc.
