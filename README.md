<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/hendprw/botify-wa/main/assets/logo-dark.svg">
  <img src="https://raw.githubusercontent.com/hendprw/botify-wa/main/assets/logo-light.svg" alt="botify-wa" width="420">
</picture>

A WhatsApp bot framework for Node.js. It provides command routing, middleware, a plugin loader, a terminal interface and an optional local web dashboard on top of a vendored copy of the Baileys protocol library.

[![npm](https://img.shields.io/npm/v/botify-wa?style=flat-square)](https://www.npmjs.com/package/botify-wa)
[![node](https://img.shields.io/node/v/botify-wa?style=flat-square)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-green?style=flat-square)](./LICENSE)

> This project is not affiliated with or endorsed by WhatsApp or Meta. It uses an unofficial protocol, and WhatsApp may restrict or ban accounts that use it.

## Contents

- [Security notice](#security-notice)
- [Requirements](#requirements)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Commands](#commands)
- [Plugins](#plugins)
- [Context](#context)
- [Events and errors](#events-and-errors)
- [Message handling](#message-handling)
- [Configuration](#configuration)
- [Command line](#command-line)
- [Web dashboard](#web-dashboard)
- [Exports](#exports)

## Security notice

- Versions 1.0.0 and earlier made the connected WhatsApp account follow a channel without asking. The behavior came from upstream code and has been removed.
- Versions 1.1.0 and earlier shipped a dashboard that accepted requests from other websites.

Use 1.1.1 or later. If you ran 1.0.0 or earlier, check your followed channels and unfollow `120363400911374213@newsletter` if you do not recognize it.

## Requirements

- Node.js 20 or later
- Git, because the `libsignal` dependency is installed from a Git repository
- Optional: `ffmpeg` on your `PATH` for video thumbnails

## Installation

```bash
npm install botify-wa
```

Optional packages:

| Package | Used for |
|---|---|
| `sharp` or `jimp` | Image thumbnails and stickers |
| `link-preview-js` | Link previews |
| `audio-decode` | Voice note waveforms |

## Quick start

To generate a new project with a `config.bt` file and example plugins:

```bash
npx botify-wa build my-bot
cd my-bot
npm install
npm start
```

Or add the library to an existing ES module project:

```js
import { Bot } from "botify-wa";

const bot = new Bot({ prefix: "!" });

bot.command("ping", async (ctx) => {
  await ctx.reply("pong");
}, { description: "Check that the bot is running" });

await bot.start();
```

On the first run, scan the QR code from WhatsApp under **Linked devices**. The session is saved in `./session`. Anyone who has this folder can use your account, so keep it out of version control.

## Commands

`bot.command(name, handler, options)` registers a command.

| Option | Type | Description |
|---|---|---|
| `aliases` | `string[]` | Other names for the command |
| `description` | `string` | Shown in command lists |
| `category` | `string` | Group name used in command lists |
| `cooldown` | `number` | Milliseconds between uses, per sender |
| `owner` | `boolean` | Only JIDs listed in `owners` |
| `admin` | `boolean` | Only group admins |

Sub-commands are chained with `.sub()`. They inherit `owner`, `admin` and `cooldown` from their parent.

```js
bot.command("admin", async (ctx) => {
  await ctx.reply("Usage: !admin ping");
}, { admin: true })
  .sub("ping", async (ctx) => ctx.reply("pong, admin"));
```

Middleware added with `bot.use(fn)` runs after the built-in logger, anti-spam, permission and cooldown middleware. Return `false` to stop the command.

## Plugins

A plugin is a `.js` file that exports a default function receiving the bot.

```js
// plugins/info.js
export default function (bot) {
  bot.command("info", async (ctx) => {
    await ctx.reply(`Sender: ${ctx.pushName}\nChat: ${await ctx.describeChat()}`);
  });
}
```

```js
import { Bot, loadPlugins } from "botify-wa";

const bot = new Bot();
await loadPlugins(bot, "./plugins", { recursive: true });
await bot.start();
```

Subfolders are only scanned when `recursive` is `true`.

## Context

Handlers receive a `ctx` object for the incoming message.

### Properties

| Group | Properties |
|---|---|
| Sender and chat | `from`, `sender`, `senderPn`, `senderLid`, `senderNumber`, `pushName`, `chatType`, `isGroup`, `isOwner`, `fromMe`, `botJid`, `botLid` |
| Message | `id`, `timestamp`, `type`, `text`, `command`, `subcommand`, `args`, `mentions`, `quoted`, `repliedToBot`, `isForwarded`, `forwardingScore`, `expiration` |
| Media | `isMedia`, `mimetype`, `caption`, `fileName`, `isPtt`, `isViewOnce`, `isAnimatedSticker` |
| Set by message type | `location`, `contact`, `contacts`, `poll`, `buttonReply`, `listReply`, `groupInvite`, `protocol` |

### Methods

| Group | Methods |
|---|---|
| Text | `reply`, `send`, `sendCard` (requires `url`) |
| Media | `sendImage`, `sendVideo`, `sendAudio`, `sendDocument`, `sendSticker`, `sendStickerPack`, `sendAlbum` |
| Interactive | `sendButtons`, `sendListMenu`, `sendButtonLocation`, `sendPoll`, `sendPollResult` |
| Other content | `sendContact`, `sendLocation`, `sendEvent`, `sendProduct`, `sendPayment`, `sendStatusMention` |
| Rich content | `sendTable`, `sendTableV2`, `sendRichList`, `sendCodeBlock`, `sendCodeBlockV2`, `sendLink`, `sendLinkV2`, `sendRichMessage` |
| Actions | `download`, `saveMedia`, `react`, `removeReaction`, `edit`, `editMessage`, `delete`, `deleteMessage`, `pin`, `unpin`, `star`, `forward`, `isMentioned` |
| Group | `isGroupAdmin`, `isBotAdmin`, `groupAdmins`, `getGroupName`, `describeChat` |

Some interactive and rich message types may not display on every WhatsApp client.

## Events and errors

| Event | Arguments |
|---|---|
| `ready` | `sock` |
| `qr` | `qr` |
| `message` | `ctx` |
| `unknownCommand` | `ctx` |
| `cooldown` | `ctx`, `remainingMs` |
| `noPermission` | `ctx`, `"owner"` or `"admin"` |
| `disconnect` | `{ statusCode, willReconnect, reconnectDelayMs, attempt, reason }` |

```js
bot.on("ready", () => console.log("Connected"));

bot.onError(async (error, ctx) => {
  console.error(error);
  await ctx?.reply("Something went wrong.");
});
```

`ctx` is `null` for errors that do not come from a message. The underlying socket is available as `bot.sock`.

## Message handling

- Messages from different chats run concurrently (16 by default). Messages from the same chat run in order.
- Each chat queues up to 25 messages; extra messages are dropped. A task that exceeds 30 seconds is reported as an error, but the handler is not cancelled.
- Messages older than 60 seconds, duplicates, status updates and broadcasts are ignored.
- Messages sent by the bot's own account are processed unless `ignoreFromMe` is `true`.
- Sends through `bot.sock.sendMessage` are rate limited: 35 per minute, bursts of 6, and 550 ms plus up to 350 ms of random delay per chat. This covers `reply`, `send` and most `ctx` send methods. **Rich content methods and `sendStatusMention` are not rate limited.**
- The bot reconnects with exponential backoff, up to 12 attempts. It does not reconnect after status codes 401, 403, 411, 440 or 500.

Rate limiting does not guarantee that an account will not be banned.

## Configuration

Options can be passed to `new Bot()` or set in a `config.bt` file in the working directory. Options passed in code take priority.

| `new Bot()` option | `config.bt` key | Default |
|---|---|---|
| `prefix` | `[bot] prefix` | `"!"` |
| `sessionPath` | `[bot] session_path` | `"./session"` |
| `logLevel` | `[bot] log_level` | `"error"` |
| `printQR` | `[bot] print_qr` | `true` |
| `owners` | `[bot] owners` | `[]` |
| `concurrency` | `[bot] concurrency` | `16` |
| `ignoreOldMessages` | `[bot] ignore_old_messages` | `true` |
| `maxMessageAgeSec` | `[bot] max_message_age_sec` | `60` |
| `ignoreFromMe` | `[bot] ignore_from_me` | `false` |
| `reconnectBaseDelay` | `[reconnect] base_delay` | `1000` |
| `reconnectMaxDelay` | `[reconnect] max_delay` | `30000` |
| `maxReconnectAttempts` | `[reconnect] max_attempts` | `12` |
| `defaultCooldown` | `[cooldown] default` | `0` |
| `cooldownMessage` | `[cooldown] message` | none (silent) |
| `antiSpam.enabled` | `[anti_spam] enabled` | `false` |
| `antiSpam.windowMs` | `[anti_spam] window_ms` | `5000` |
| `antiSpam.maxMessages` | `[anti_spam] max_messages` | `5` |
| `rateLimit.enabled` | `[rate_limit] enabled` | `true` |
| `cli.enabled` | `[cli] enabled` | `true` |
| `cli.interactive` | `[cli] interactive` | `true` in a terminal |
| `dashboard.enabled` | `[dashboard] enabled` | `false` |
| `dashboard.port` | `[dashboard] port` | `3000` |
| `dashboard.host` | `[dashboard] host` | `"127.0.0.1"` |

Projects generated by `botify-wa build` turn on anti-spam (6 commands per 5 seconds) and the dashboard in their `config.bt`.

Owners are full JIDs:

```ini
[bot]
owners = ["628XXXXXXXXXX@s.whatsapp.net"]
```

## Command line

```bash
npx botify-wa build <name>          # create a project
npx botify-wa start [--port 3000]   # run with the dashboard, loading ./plugins
npx botify-wa version
npx botify-wa help
```

While the bot runs in an interactive terminal:

| Command | Description |
|---|---|
| `/help` | List terminal commands |
| `/status` | Connection, uptime and memory |
| `/plugins` | Registered bot commands |
| `/logs` | Last 12 log entries |
| `/qr` | Show the pairing QR code again |
| `/dashboard` | Dashboard URL |
| `/restart` | Reconnect |
| `/clear` | Clear the screen |
| `/quit` | Stop the bot |

## Web dashboard

```js
const bot = new Bot({ dashboard: { enabled: true, port: 3000 } });
```

Open `http://127.0.0.1:3000` to see the pairing QR code, status, logs and commands, to reconnect, or to send a test message.

**The dashboard has no login.** It only listens on loopback addresses and rejects cross-origin requests, but any program or user on the same machine can use it. Do not expose it through a reverse proxy or tunnel.

## Exports

```js
import {
  Bot, Context, Quoted, PluginManager, loadPlugins,
  loadConfig, parseConfig, middlewares,
  downloadMedia, saveMedia, resolveMediaSource, resolveThumbnail,
  FastLRUCache, PartitionQueue, OutboundRateLimiter,
  BotifyCLI, WebDashboard, qrToSvg,
  DisconnectReason, useMultiFileAuthState,
  USyncUsernameProtocol,
  buildWebuiMessage, sendInlineWebUI, generateWebuiMessageId,
  A2UI, sendA2UIWidget,
  ANCHORGUARD_DEFAULTS, detectBug, createAnchorGuard, createAntiBugGuard,
  resizeImage, convertToWhatsAppVideo, convertToOpusAudio,
  getVideoThumbnail, probeMedia, getMp4Duration,
} from "botify-wa";
```

New core utilities (v1.1.3):

| Module | Exports | Notes |
|---|---|---|
| USync username | `USyncUsernameProtocol` | Also available via `USyncQuery.withUsernameProtocol()` |
| Inline WebUI | `buildWebuiMessage`, `sendInlineWebUI`, `generateWebuiMessageId` | Experimental WA internal format (`GenAIaeacdsnwHtmlPrimitive`) |
| A2UI widgets | `A2UI`, `sendA2UIWidget` | Experimental WA internal format (`bloksWidget`) |
| AnchorGuard | `ANCHORGUARD_DEFAULTS`, `detectBug`, `createAnchorGuard`, `createAntiBugGuard` | Anti force-close, malformed payload & burst protection |
| Media processor | `getMp4Duration`, `probeMedia`, `resizeImage`, `convertToWhatsAppVideo`, `convertToOpusAudio`, `getVideoThumbnail` | Lazy imports (`sharp` & `ffmpeg` optional) |

## License

MIT. See [LICENSE](./LICENSE). The code in `vendor/core/` comes from Baileys; its notice is in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).