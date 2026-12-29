# Recipes

Copy, paste and adapt.

## Reminder

```js
bot.command("remind", async (ctx) => {
  const [minutes, ...words] = ctx.args;
  const n = Number(minutes);
  if (!(n > 0 && n <= 1440) || !words.length) {
    return ctx.reply("Usage: !remind <1-1440 minutes> <text>");
  }
  const chat = ctx.from;
  setTimeout(() => {
    bot.sock?.sendMessage(chat, { text: "⏰ " + words.join(" ") })
      .catch((e) => console.error(e));
  }, n * 60_000);
  await ctx.reply(`OK, in ${n} minute(s).`);
}, { cooldown: 5000 });
```

Timers are lost on restart.

## Image to sticker

Requires `npm install sharp`.

```js
import sharp from "sharp";

bot.command("sticker", async (ctx) => {
  const media = ctx.type === "image" ? ctx : ctx.quoted?.type === "image" ? ctx.quoted : null;
  if (!media) return ctx.reply("Send an image with the caption !sticker, or reply to one.");

  const webp = await sharp(await media.download())
    .resize(512, 512, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp()
    .toBuffer();
  await ctx.sendSticker(webp);
}, { cooldown: 5000 });
```

## Call an HTTP API

```js
bot.command("repo", async (ctx) => {
  const name = ctx.args[0];
  if (!/^[\w.-]+\/[\w.-]+$/.test(name ?? "")) return ctx.reply("Usage: !repo owner/name");

  const res = await fetch(`https://api.github.com/repos/${name}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return ctx.reply("Not found.");
  const data = await res.json();
  await ctx.reply(`*${data.full_name}*\n⭐ ${data.stargazers_count}\n${data.description ?? ""}`);
}, { cooldown: 10_000 });
```

## Keyword auto-reply

```js
const answers = new Map([["price", "See !menu"], ["hours", "09:00–17:00"]]);

bot.on("message", async (ctx) => {
  if (ctx.fromMe || ctx.isGroup || ctx.command) return;
  const answer = answers.get(ctx.text.trim().toLowerCase());
  if (answer) await ctx.reply(answer);
});
```

## Bot status command

```js
bot.command("status", async (ctx) => {
  const s = bot.getStatusSnapshot();
  await ctx.reply(
    `Uptime: ${Math.floor(s.uptimeMs / 60000)} min\n` +
    `Messages: ${s.stats.messagesReceived}\n` +
    `Errors: ${s.stats.errors}\n` +
    `RAM: ${(s.memory.rss / 1048576).toFixed(0)} MB`);
}, { owner: true });
```
