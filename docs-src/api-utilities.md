# Utilities and exports

Lower-level pieces for advanced use.

## Import list

```js
import {
  Bot, Context, Quoted, PluginManager, loadPlugins,
  loadConfig, parseConfig, middlewares,
  downloadMedia, saveMedia, resolveMediaSource, resolveThumbnail, resolveHighQualityThumbnail, toVcard,
  detectMessageType, isMediaType, extractPlainText,
  engine, FastLRUCache, PartitionQueue, OutboundRateLimiter, WorkerPool,
  ui, BotifyCLI, WebDashboard, qrToSvg,
  DisconnectReason, useMultiFileAuthState, Dugong,
  makeStickerPack, RichSubMessageType, CodeHighlightType,
  USyncUsernameProtocol,
  buildWebuiMessage, sendInlineWebUI, generateWebuiMessageId,
  A2UI, sendA2UIWidget,
  ANCHORGUARD_DEFAULTS, detectBug, createAnchorGuard, createAntiBugGuard,
  resizeImage, convertToWhatsAppVideo, convertToOpusAudio,
  getVideoThumbnail, probeMedia, getMp4Duration,
} from "botify-wa";
```

## Helpers

| Function | Description |
|---|---|
| `downloadMedia(sock, raw, { asStream })` | Download from a raw message |
| `saveMedia(sock, raw, path)` | Download to disk |
| `resolveMediaSource(source)` | Turn a path or URL into `{ url }` |
| `resolveThumbnail(source, width = 192)` | Small JPEG buffer |
| `toVcard({ name, number, organization })` | vCard string |
| `detectMessageType(message)` | `{ type, key, content, normalized }` |
| `parseConfig(text)` / `loadConfig(dir)` | Parse `config.bt` |
| `qrToSvg(qr)` | QR code as SVG |

## FastLRUCache

```js
const cache = new FastLRUCache({ maxSize: 500, defaultTtlMs: 60_000 });
const user = await cache.getOrFetch(id, () => db.findUser(id));
```

`getOrFetch` shares one in-flight request between concurrent callers. Also: `get`, `set`, `has`, `delete`, `clear`, `size`.

## PartitionQueue

```js
const queue = new PartitionQueue({ maxConcurrency: 4, maxQueuePerPartition: 25, taskTimeoutMs: 30_000 });
await queue.enqueue(userId, () => doWork());
```

Tasks with the same key run in order. A full queue rejects with code `QUEUE_OVERLOAD`.

## OutboundRateLimiter

```js
const limiter = new OutboundRateLimiter({ globalPerMinute: 20, burst: 3 });
await limiter.schedule(jid, () => sendSomething());
limiter.dispose();
```

You can use it to pace the methods that bypass the built-in limiter:

```js
await limiter.schedule(ctx.from, () => ctx.sendTable("T", ["a"], [["1"]]));
```

## Rich message builders

For use outside a `Context`, for example in a scheduled job: `generateTableContent`, `generateTableContentV2`, `toTableMetadataV2`, `generateListContent`, `generateCodeBlockContent`, `generateCodeBlockContentV2`, `tokenizeCode`, `tokenizeCodeV2`, `generateLinkContent`, `generateLinkContentV2`, `generateRichMessageContent`, `generateUnifiedResponseContent`, `captureUnifiedResponse`.

## USync username protocol

Query WhatsApp usernames via `USyncQuery`:

```js
import { USyncUsernameProtocol } from "botify-wa";
import { USyncQuery, USyncUser } from "botify-wa/vendor/core/lib/WAUSync/index.js";

const query = new USyncQuery()
  .withUsernameProtocol()
  .withUser(new USyncUser().withId("628123456789@s.whatsapp.net"));
```

## Inline WebUI (experimental)

Build or send an inline HTML bubble (`botForwardedMessage > richResponseMessage`):

```js
import { buildWebuiMessage, sendInlineWebUI } from "botify-wa";

await sendInlineWebUI(bot.sock, jid, "<h1>Hello</h1>", "My WebUI");
```

Exports: `WEBUI_PRIMITIVE_TYPENAME`, `DEFAULT_BOT_JID`, `DEFAULT_FORWARD_ORIGIN`, `WEBUI_MAX_PAYLOAD_BYTES`, `generateWebuiMessageId`, `buildWebuiMessage`, `sendInlineWebUI`.

!!! warning "Experimental WhatsApp format"
    `sendInlineWebUI` and `sendA2UIWidget` use internal WhatsApp message schemas. Sending may succeed without errors while older or unsupported clients do not render the widget. Test on a target device before relying on them.

## A2UI widgets (experimental)

Declarative widget builder sent via `interactiveMessage.bloksWidget`:

```js
import { A2UI, sendA2UIWidget } from "botify-wa";

const ui = new A2UI();
const title = ui.text("Hello", { variant: "h1" });
ui.root([title]);

await sendA2UIWidget(bot.sock, jid, { a2ui: ui, bodyText: "Widget" });
```

Also supports `.image()`, `.video()`, `.checkbox()`, `.textField()`, `.button()`, `.card()`, `.column()`, `.row()`, `.divider()`, `.choicePicker()`, and `.listCard()`.

## AnchorGuard (anti force-close)

Detects oversized, deeply nested, circular, or invisible/combining-character flood payloads and optionally deletes them or blocks the sender:

```js
import { detectBug, createAnchorGuard } from "botify-wa";

const guard = createAnchorGuard(bot.sock, {
  autoDelete: true,
  guardIncoming: true,
  guardOutgoing: true,
  burstThreshold: 8,
  burstWindowMs: 4000,
});

// Or check a single message manually:
const { flagged, reasons } = detectBug(rawMessage);
```

Exports: `ANCHORGUARD_DEFAULTS`, `detectBug`, `createAnchorGuard`, `createAntiBugGuard` (alias).

## Media processor

Centralized media helpers with lazy dynamic imports (`sharp`, `fluent-ffmpeg`, and `music-metadata` are only loaded when called):

| Function | Dependency | Description |
|---|---|---|
| `getMp4Duration(buffer, { silent })` | None | Read MP4 duration directly from `moov`/`mvhd` atoms |
| `probeMedia(buffer, mimeType)` | `music-metadata` | Extract duration, bitrate, container, and codec |
| `resizeImage(buffer, opts)` | `sharp` (optional) | Resize/convert image to JPEG, PNG, or WebP |
| `convertToWhatsAppVideo(buffer, opts)` | `fluent-ffmpeg` + `ffmpeg` | Transcode video to H.264/AAC MP4 |
| `convertToOpusAudio(buffer, opts)` | `fluent-ffmpeg` + `ffmpeg` | Convert audio to OGG/Opus voice note |
| `getVideoThumbnail(buffer, timeSec, opts)` | `fluent-ffmpeg` + `sharp` | Extract a JPEG thumbnail frame from video |
