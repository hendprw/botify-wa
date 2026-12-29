# Events and errors

Observe the bot and handle failures.

## Events

| Event | Arguments | When |
|---|---|---|
| `ready` | `sock` | Connected, again after each reconnect |
| `qr` | `qr` string | A pairing code is available |
| `message` | `ctx` | Every accepted message |
| `unknownCommand` | `ctx` | Prefix used with no matching command |
| `cooldown` | `ctx, remainingMs` | Blocked by cooldown |
| `noPermission` | `ctx, "owner" \| "admin"` | Denied |
| `disconnect` | `info` | Connection closed |

```js
bot.on("disconnect", ({ statusCode, willReconnect, reconnectDelayMs, attempt, reason }) => {
  if (!willReconnect) {
    console.error("Stopped:", reason, statusCode);
    process.exit(1);
  }
});
```

`reconnectDelayMs` and `attempt` are present when reconnecting; `reason` when not. `bot.off(event, fn)` removes a listener.

## Errors

```js
bot.onError(async (error, ctx) => {
  console.error(ctx?.command ?? "(no command)", error);
  await ctx?.reply("Something went wrong.");
});
```

- It receives errors from commands, middleware, event listeners and the queue.
- `ctx` is `null` when the error is not tied to a command. Always use `ctx?.`.
- Several handlers may be registered; all run.
- With no handler, errors go to `console.error`, or only to the log while the terminal UI is active.

!!! warning "Fix this in generated projects"
    The generated `index.js` reads `ctx.command` without `?.`, which fails for errors that have no message.

## Shut down cleanly

```js
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, async () => {
    await bot.stop();
    process.exit(0);
  });
}
```

## Use the raw socket

`bot.sock` and `ctx.sock` are the Baileys-compatible socket. It is `null` before `start()` and replaced on reconnect, so do not keep your own reference.

```js
bot.on("ready", async () => {
  await bot.sock.sendMessage("628123456789@s.whatsapp.net", { text: "Bot is up" });
});
```
