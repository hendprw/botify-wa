# Plugins

Keep one feature per file and load a whole folder.

## Write a plugin

A plugin is a `.js` file whose default export is a function receiving the bot. It may be async.

```js
// plugins/greet.js
export default function (bot) {
  bot.command("greet", async (ctx) => {
    await ctx.reply(`Hi ${ctx.pushName}!`);
  }, { category: "General", description: "Say hello" });

  bot.on("message", async (ctx) => {
    if (!ctx.fromMe && !ctx.command && ctx.text.toLowerCase() === "hello") {
      await ctx.reply("Hello!");
    }
  });
}
```

## Load a folder

```js
import { Bot, loadPlugins } from "botify-wa";

const bot = new Bot();
const { loaded, failed } = await loadPlugins(bot, "./plugins", { recursive: true });
if (failed.length) console.error(failed.map((f) => f.file));
await bot.start();
```

| Behavior | Detail |
|---|---|
| Path | Relative to the current working directory |
| Files | `.js` only, loaded in sorted order |
| Subfolders | Only with `recursive: true` |
| Errors | A broken file is logged and listed in `failed`; the others still load |
| Missing or empty folder | A warning, and empty lists |

Later files override earlier commands with the same name. There is no hot reload: restart, or use `npm run dev` in a generated project.

!!! note "Helper files"
    Every `.js` file in the folder is treated as a plugin. Keep shared helpers outside it, for example in `lib/`.

## Share state between plugins

```js
// lib/store.js
export const store = new Map();
```

```js
// plugins/note.js
import { store } from "../lib/store.js";

export default function (bot) {
  bot.command("save", async (ctx) => {
    store.set(ctx.sender, ctx.args.join(" "));
    await ctx.reply("Saved.");
  }).sub("show", async (ctx) => ctx.reply(store.get(ctx.sender) ?? "Nothing saved."));
}
```

This store is lost on restart. Use a file or database for anything you must keep.
