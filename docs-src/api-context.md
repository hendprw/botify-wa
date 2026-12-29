# Context API

Every property and method of `ctx`.

## Properties

### Chat and sender

| Property | Type | Description |
|---|---|---|
| `from` | string | Chat JID |
| `sender` | string | Author JID |
| `senderPn`, `senderLid` | string \| null | Phone and LID forms |
| `senderNumber` | string | Digits before `@` |
| `pushName` | string | Display name, `"Unknown"` if missing |
| `chatType` | string | `group`, `private`, `channel`, `broadcast` |
| `isGroup`, `isOwner`, `fromMe` | boolean | |
| `botJid`, `botLid` | string \| null | The bot's own IDs |

### Message

| Property | Type | Description |
|---|---|---|
| `id` | string | Message ID |
| `timestamp` | number | Unix seconds |
| `type` | string | See [Receiving messages](receiving.html) |
| `text` | string | Text, caption or tapped id |
| `command`, `subcommand` | string \| null | Parsed names |
| `args` | string[] | Arguments |
| `mentions` | string[] | Mentioned JIDs |
| `quoted` | Quoted \| null | The replied-to message |
| `repliedToBot`, `isForwarded` | boolean | |
| `forwardingScore`, `expiration` | number | |
| `isMedia`, `isPtt`, `isViewOnce`, `isAnimatedSticker` | boolean | |
| `mimetype`, `caption`, `fileName` | string \| null | |
| `raw` | object | The original message |
| `sock` | object | The socket |
| `botConfig` | object | `prefix`, `owners` |

Type-specific: `location`, `contact`, `contacts`, `poll`, `buttonReply`, `listReply`, `groupInvite`, `protocol`.

## Methods

All return promises except `isMentioned`.

### Text

- `reply(text, options)`
- `send(content, options)`
- `sendCard({ url, text, title, description, thumbnail, thumbnailWidth, highQuality }, options)`

### Media

- `sendImage(source, options)`
- `sendVideo(source, options)`
- `sendAudio(source, options)`
- `sendDocument(source, options)`
- `sendSticker(source, options)`
- `sendStickerPack({ name, publisher, description, stickers, cover }, options)`
- `sendAlbum(items, options)`

### Interactive and other

- `sendButtons(content, buttons, options)`
- `sendListMenu(content, sections, options)`
- `sendButtonLocation(content, options)`
- `sendPoll({ name, options, selectableCount }, sendOptions)`
- `sendPollResult({ name, votes }, options)`
- `sendContact(contacts, { displayName })`
- `sendLocation({ latitude, longitude, name, address }, options)`
- `sendEvent({ name, description, startTime, endTime, location }, options)`
- `sendProduct(product, options)`
- `sendPayment({ amount, currency, note, from }, options)`
- `sendStatusMention(content, jids)`

### Rich

- `sendTable(title, headers, rows, options)`
- `sendTableV2(table, options)`
- `sendRichList(title, items, options)`
- `sendCodeBlock(code, options)`
- `sendCodeBlockV2(code, options)`
- `sendLink(text, links, options)`
- `sendLinkV2(text, links, options)`
- `sendRichMessage(submessages, options)`

### Actions and media

- `download({ asStream })`, `saveMedia(path, options)`
- `react(emoji)`, `removeReaction()`
- `editMessage(target, content)`, `edit(text)`
- `deleteMessage(target)`, `delete()`
- `pin(seconds)`, `unpin()`, `star(boolean)`, `forward(jid, options)`
- `isMentioned(jid)`

### Group

- `isGroupAdmin()`, `isBotAdmin()`, `groupAdmins()`, `getGroupName()`, `describeChat()`

## Quoted

`ctx.quoted` has `raw`, `sender`, `senderNumber`, `fromMe`, `type`, `text`, `isMedia`, `mimetype`, `caption`, `fileName`, `isViewOnce`, `mentions`, and the methods `download()`, `saveMedia()`, `react()`, `delete()`.
