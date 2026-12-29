# How it works

What happens between a message arriving and your handler running.

## The layers

| Layer | Job |
|---|---|
| Your code | Commands, plugins, event listeners |
| `Bot` | Config, connection, reconnect, middleware, dispatch |
| `Context` | One object per message, with read fields and send methods |
| `vendor/core` | A vendored copy of Baileys: encryption, socket, protocol |

## The life of a message

1. The socket receives a new message.
2. It is **dropped** if it is a status update, has no content, is older than 60 seconds, or was already seen. Your own account's messages are kept unless `ignoreFromMe` is `true`.
3. It enters a queue for its chat. Different chats run in parallel; one chat runs in order.
4. A `Context` is built and the `message` event fires, for **every** message.
5. If the text starts with the prefix (or is a button or list tap), it is parsed into `command` and `args`.
6. No matching command: the `unknownCommand` event fires.
7. Middleware runs: **logger → anti-spam → permission → cooldown → yours**. Returning `false` stops here.
8. The command handler runs. A thrown error goes to `onError`.

!!! note "Middleware only sees commands"
    `bot.use()` runs for registered commands only. To react to ordinary messages, listen to the `message` event.

## Limits

| Limit | Value |
|---|---|
| Chats processed at once | 16 (`concurrency`) |
| Queued messages per chat | 25, extra messages are dropped |
| Queued messages in total | 500 |
| Task timeout | 30 s. An error is reported, but your handler keeps running |

For long jobs, reply first and continue without `await`:

```js
bot.command("report", async (ctx) => {
  await ctx.reply("Working on it…");
  buildReport()                       // runs outside the chat queue
    .then((text) => ctx.reply(text))
    .catch((err) => console.error(err));
});
```

## Outgoing rate limit

Calls through `bot.sock.sendMessage` (which covers `reply`, `send` and most send methods) pass a limiter:

- 35 messages per minute across all chats, with bursts of 6
- at least 550 ms plus up to 350 ms of random delay per chat
- at most 200 waiting messages; beyond that a send rejects
- 5 failed sends in a row pause sending for 15 seconds

`sendTable`, `sendTableV2`, `sendRichList`, `sendCodeBlock`, `sendCodeBlockV2`, `sendLink`, `sendLinkV2`, `sendRichMessage` and `sendStatusMention` **bypass it**. The limiter lowers risk but cannot prevent a ban.

## Reconnecting

On an unexpected disconnect the bot retries with exponential backoff (1 s doubling to 30 s, ±25 % jitter), up to 12 attempts. The counter resets once connected.

| Code | Meaning | Behavior |
|---|---|---|
| 401 | Logged out | Stops. Delete `session` and pair again |
| 403 | Account restricted or banned | Stops |
| 411 | Multi-device mismatch | Stops |
| 440 | Another session replaced this one | Stops. Run only one instance |
| 500 | Bad session | Stops. Delete `session` and pair again |
| 515 | Restart required (normal after pairing) | Reconnects after 350 ms |
| Other | Network and temporary errors | Reconnects with backoff |

## Caches

Group metadata is cached for 5 minutes and cleared when the group changes or the bot reconnects, so admin checks do not query WhatsApp on every message.
