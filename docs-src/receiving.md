# Receiving messages

Everything you can read from the incoming message.

## Text and type

`ctx.text` is the message text, or the caption of an image, video or document, or the `id` of a tapped button or list row. `ctx.type` says what arrived.

| `ctx.type` | Extra fields |
|---|---|
| `text` | |
| `image`, `video`, `document` | `mimetype`, `caption`, `fileName` |
| `audio` | `isPtt` (voice note) |
| `sticker` | `isAnimatedSticker` |
| `location`, `liveLocation` | `location { latitude, longitude, name, address }` |
| `contact` / `contacts` | `contact` / `contacts[] { displayName, vcard }` |
| `poll` | `poll { name, options, selectableCount }` |
| `buttonsResponse`, `templateButtonReply` | `buttonReply { id, text }` |
| `interactiveResponse` | `buttonReply { id, name }`, `listReply` for list taps |
| `listResponse` | `listReply { id, title }` |
| `groupInvite` | `groupInvite { jid, code, expiration, name }` |
| `protocol` | `protocol { kind, key, editedText }`, `kind` is `edit`, `delete`, `ephemeralSetting` or `unknown` |
| `reaction`, `pollUpdate`, `product`, `order`, `event`, `call` | use `ctx.raw` |
| `unsupported`, `unknown` | use `ctx.raw` |

Disappearing and view-once wrappers are unwrapped, so the type is the real content.

## React to non-command messages

```js
bot.on("message", async (ctx) => {
  if (ctx.fromMe) return;                 // avoid replying to yourself forever
  if (ctx.type === "location") {
    const { latitude, longitude } = ctx.location;
    await ctx.reply(`You are at ${latitude}, ${longitude}`);
  }
});
```

## Replies (quoted messages)

```js
bot.command("who", async (ctx) => {
  if (!ctx.quoted) return ctx.reply("Reply to a message first.");
  await ctx.reply(`From ${ctx.quoted.senderNumber}, type ${ctx.quoted.type}: ${ctx.quoted.text}`);
});
```

`ctx.repliedToBot` is `true` when the quoted message is the bot's.

## Download media

```js
bot.command("save", async (ctx) => {
  const media = ctx.isMedia ? ctx : ctx.quoted?.isMedia ? ctx.quoted : null;
  if (!media) return ctx.reply("Send or reply to a file.");

  const buffer = await media.download();
  await ctx.reply(`Got ${buffer.length} bytes (${media.mimetype})`);
});
```

For large files use `await media.saveMedia("./downloads/file.bin")` (the folder must exist) or `await media.download({ asStream: true })`.

!!! warning "File names come from the sender"
    Never use `ctx.fileName` directly as a path. Generate your own name, for example from `ctx.id`.

## Mentions

```js
ctx.mentions;                          // JIDs mentioned in this message
ctx.isMentioned(ctx.botJid);           // was the bot mentioned?
ctx.isMentioned(ctx.botLid);
```

Groups may identify members by LID, so check both.

## Who sent it

| Field | Meaning |
|---|---|
| `from` | The chat (group or person) |
| `sender` | The author's JID, phone or LID form |
| `senderPn` | Phone JID, or `null` if WhatsApp did not provide it |
| `senderLid` | LID, or `null` |
| `senderNumber` | Digits before `@`. With no phone JID this is the LID number |
