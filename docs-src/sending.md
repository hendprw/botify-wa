# Text and media

Send messages from a handler with `ctx`.

## Text

```js
await ctx.reply("Quoted reply");
await ctx.send({ text: "Plain message" });
await ctx.send({ text: "Hi @628123456789", mentions: ["628123456789@s.whatsapp.net"] });
```

WhatsApp formatting works in text: `*bold*`, `_italic_`, `~strike~` and triple backticks for monospace.

`reply` and `send` return the sent message, so you can edit or delete it later.

```js
const sent = await ctx.reply("Loading…");
await ctx.editMessage(sent, { text: "Done" });
await ctx.deleteMessage(sent);
```

## Media sources

Every media method accepts a `Buffer`, a local path, an `http(s)` URL, a `data:` URL, or `{ url }` / `{ stream }`.

!!! danger "Do not pass user input as a source"
    A string is treated as a path or URL. `ctx.sendImage(ctx.args[0])` would let a user read files from your server or make it fetch internal addresses. Validate first.

## Image, video, audio

```js
await ctx.sendImage("./cat.jpg", { caption: "A cat" });
await ctx.sendVideo("./clip.mp4", { gifPlayback: true });
await ctx.sendAudio("./song.m4a");                  // mimetype audio/mp4
await ctx.sendAudio("./note.ogg", { ptt: true, mimetype: "audio/ogg; codecs=opus" });
```

Media methods quote the incoming message by default. Pass `quoted: false` to send without a quote. Other options go into the message content.

## Documents

```js
await ctx.sendDocument(Buffer.from("a,b\n1,2"), {
  fileName: "data.csv",
  mimetype: "text/csv",
});
```

Defaults are `fileName: "file"` and `mimetype: "application/octet-stream"`.

## Stickers and albums

```js
await ctx.sendSticker("./sticker.webp");            // WebP works best

await ctx.sendStickerPack({
  name: "My pack",
  publisher: "Me",
  stickers: [{ url: "./a.webp", emojis: ["😀"] }, { url: "./b.webp" }],
});

await ctx.sendAlbum([
  { image: "./1.jpg", caption: "One" },
  { image: "./2.jpg" },
]);
```

`publisher` defaults to a name set by the upstream library, so set your own.

## Link card

```js
await ctx.sendCard({
  text: "Read this:",
  url: "https://example.com",       // required, shown in the message
  title: "Example",
  description: "A preview card",
  thumbnail: "./thumb.jpg",
});
```

The thumbnail is uploaded for a sharp preview; set `highQuality: false` to only embed a small one.
