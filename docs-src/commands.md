# Commands

Register commands, group them, and control who can run them.

## Register a command

```js
bot.command(name, handler, options);
```

```js
bot.command("echo", async (ctx) => {
  if (!ctx.args.length) return ctx.reply("Usage: !echo <text>");
  await ctx.reply(ctx.args.join(" "));
}, {
  aliases: ["say"],
  description: "Repeat your text",
  category: "Tools",
  cooldown: 3000,
});
```

Names and aliases are case-insensitive. Registering an existing name **replaces** the old command.

## Options

| Option | Type | Default | Description |
|---|---|---|---|
| `aliases` | `string[]` | `[]` | Other names |
| `description` | `string` | `""` | Shown in menus and the dashboard |
| `category` | `string` | `null` | Group in menus |
| `cooldown` | `number` | `0` | Milliseconds between uses, per sender |
| `owner` | `boolean` | `false` | Only listed owners |
| `admin` | `boolean` | `false` | Only group admins. Always denied in private chats |

## Arguments

The text after the command is split on whitespace.

```js
// "!remind 10 buy milk"
ctx.command;            // "remind"
ctx.args;               // ["10", "buy", "milk"]
const [minutes, ...words] = ctx.args;
const note = words.join(" ");
```

Line breaks are also separators. To keep the original formatting, slice `ctx.text`:

```js
const body = ctx.text.slice(ctx.text.indexOf(ctx.command) + ctx.command.length).trim();
```

(`ctx.command` is lowercased, so compare against `ctx.text.toLowerCase()` if users may type capitals.)

## Sub-commands

```js
bot.command("group", async (ctx) => {
  await ctx.reply("Usage: !group name | admins");
}, { category: "Group" })
  .sub("name", async (ctx) => ctx.reply(await ctx.getGroupName() ?? "Not a group"))
  .sub("admins", async (ctx) => {
    const admins = await ctx.groupAdmins();
    await ctx.send({
      text: admins.map((j) => "@" + j.split("@")[0]).join("\n") || "No admins",
      mentions: admins,
    });
  }, { aliases: ["adm"] });
```

- Inside a sub-command, `ctx.args` starts **after** the sub-command and `ctx.subcommand` holds the word that was typed.
- `owner`, `admin` and `cooldown` are inherited from the parent unless overridden.
- One level only: `.sub()` returns the parent builder.
- `bot.command()` returns a builder, not the bot, so do not chain `.command().command()`.

## Owner-only commands

```js
const bot = new Bot({ owners: ["628123456789@s.whatsapp.net"] });

bot.command("restart", async (ctx) => {
  await ctx.reply("Restarting…");
  process.exit(0);          // your process manager starts it again
}, { owner: true });
```

Owners are full JIDs. A phone JID (`…@s.whatsapp.net`) or a LID (`…@lid`) both work. `ctx.isOwner` tells you the result.

## Cooldowns

```js
const bot = new Bot({
  defaultCooldown: 2000,   // for commands without their own
  cooldownMessage: (ctx, ms) => `Wait ${Math.ceil(ms / 1000)} s.`,
});
```

Cooldowns are per sender and per command; aliases share one, sub-commands each have their own. Without `cooldownMessage` the command is ignored silently. The warning is sent once per window.

!!! bug "{remaining} is not replaced"
    The generated `config.bt` suggests `message = "Tunggu {remaining}s"`. In 1.1.1 a string is sent exactly as written. Use the function form in code to show the time.

## Permission messages

```js
new Bot({
  permissionMessages: {
    owner: "Owner only.",
    admin: (ctx) => `${ctx.pushName}, group admins only.`,
  },
});
```

Each sender gets a denial reply at most once per 5 seconds. Listen to `noPermission` to log attempts.

## Build a menu

```js
bot.command("menu", async (ctx) => {
  const p = bot.options.prefix;
  const text = [...bot.plugins.listByCategory()]
    .map(([category, list]) =>
      `*${category}*\n` + list.map((c) => `${p}${c.name} — ${c.description}`).join("\n"))
    .join("\n\n");
  await ctx.reply(text);
});
```

Commands without a category are listed under `uncategorized`.
