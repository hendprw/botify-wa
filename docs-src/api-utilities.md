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
