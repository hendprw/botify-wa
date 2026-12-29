# Getting started

Install botify-wa, pair your WhatsApp account, and answer your first command.

## Requirements

- **Node.js 20 or later.** Check with `node -v`.
- **Git**, because the `libsignal` dependency is installed from a Git repository.
- A WhatsApp account. Use a spare number while you develop.
- Optional: `ffmpeg` on your `PATH` for video thumbnails.

!!! warning "Unofficial protocol"
    botify-wa is not affiliated with or endorsed by WhatsApp or Meta. WhatsApp may restrict or ban accounts that use it.

## Option A: generate a project

```bash
npx botify-wa build my-bot
cd my-bot
npm install
npm start
```

The generator creates:

```text
my-bot/
├── index.js          # creates the Bot, loads plugins, handles events
├── config.bt         # settings
├── package.json      # "start" and "dev" (node --watch) scripts
├── .gitignore        # node_modules/, session/, .env, *.log
└── plugins/
    ├── admin.js      # !admin, !admin ban, !admin kick (examples only)
    ├── info.js       # !info
    ├── location.js   # !lokasi
    ├── menu.js       # !menu, !help
    └── ping.js       # see the note below
```

The name is lowercased and characters other than `a-z`, `0-9`, `-` and `_` become `-`. The target folder must not exist or must be empty.

!!! bug "In 1.1.1 there is no !ping command"
    The generated `plugins/ping.js` registers `info` a second time and overrides `info.js`. Replace its contents with:

    ```js
    export default function (bot) {
      bot.command("ping", async (ctx) => {
        await ctx.reply("pong");
      }, { category: "Umum", description: "Check that the bot is alive" });
    }
    ```

## Option B: add to an existing project

botify-wa is ESM only, so your `package.json` needs `"type": "module"`.

```bash
npm init -y
npm pkg set type=module
npm install botify-wa
```

```js
// index.js
import { Bot } from "botify-wa";

const bot = new Bot({ prefix: "!" });

bot.command("ping", async (ctx) => {
  await ctx.reply("pong");
}, { description: "Check that the bot is running" });

bot.on("ready", () => console.log("Connected"));

await bot.start();
```

```bash
node index.js
```

## Pair your account

1. Run the bot. A QR code appears in the terminal.
2. On your phone open **WhatsApp → Linked devices → Link a device**.
3. Scan the code. WhatsApp then asks the bot to restart the connection once; botify-wa does this automatically.
4. Send `!ping` to the number, from another account or from your own.

The login is saved in `./session`. To pair again, stop the bot and delete that folder.

!!! danger "Protect the session folder"
    Anyone who has `./session` can use your account. Never commit it, upload it or share it.

## Optional packages

| Package | Used for |
|---|---|
| `sharp` or `jimp` | Image thumbnails and stickers |
| `link-preview-js` | Automatic link previews |
| `audio-decode` | Voice note waveforms |

Without `sharp` the core prints a warning at startup. Install it with `npm install sharp`.

## Next steps

- [Commands](commands.html): sub-commands, permissions and cooldowns
- [Plugins](plugins.html): one file per feature
- [Receiving messages](receiving.html): read text, media, replies and taps
