# Middleware

Run code before every command: blocking, logging, maintenance mode.

## Write one

```js
bot.use(async (ctx) => {
  if (ctx.isGroup && !allowedGroups.has(ctx.from)) return false;
});
```

Return `false` to stop. Return anything else to continue. Middleware runs in registration order, **after** the built-ins, so denied or cooling-down commands never reach yours.

## Examples

### Maintenance mode

```js
let maintenance = false;

bot.command("maintenance", async (ctx) => {
  maintenance = ctx.args[0] === "on";
  await ctx.reply(`Maintenance: ${maintenance ? "on" : "off"}`);
}, { owner: true });

bot.use(async (ctx) => {
  if (maintenance && !ctx.isOwner) {
    await ctx.reply("Under maintenance.");
    return false;
  }
});
```

### Block list

```js
const blocked = new Set(["628000000000"]);
bot.use((ctx) => (blocked.has(ctx.senderNumber) ? false : undefined));
```

## Built-in middleware

| Order | Name | Configure with |
|---|---|---|
| 1 | logger | `logger` |
| 2 | anti-spam (off by default) | `antiSpam` |
| 3 | permission | `permissionMessages`, command `owner` / `admin` |
| 4 | cooldown | `defaultCooldown`, `cooldownMessage`, command `cooldown` |

### Logger

```js
new Bot({
  logger: {
    showPn: false,
    format: (ctx) => `${ctx.senderNumber} ran ${ctx.command}`,
    logFn: (line) => myLogFile.write(line + "\n"),
  },
});
```

`format` may be async. `logger: { enabled: false }` turns it off. `format` and `logFn` can only be set in code.

!!! note "Privacy"
    The default log line contains the sender's name, number, chat name and arguments.

### Anti-spam

```js
new Bot({
  antiSpam: {
    enabled: true,
    windowMs: 5000,
    maxMessages: 5,
    message: "Slow down.",
  },
});
```

It counts commands from one sender across all chats. The warning is sent once per window; further commands are dropped.

### Use them on their own

The factories are exported as `middlewares.logger`, `middlewares.antiSpam`, `middlewares.permission` and `middlewares.cooldown`. The `Bot` already registers them, so adding them again applies them twice.
