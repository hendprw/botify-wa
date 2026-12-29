# Troubleshooting

## Connecting

### No QR code appears
A saved session is reused, so none is needed. To pair again, stop the bot and delete `./session`. Also check that `printQR` is `true`.

### The bot stopped reconnecting
It gives up after 12 attempts, or at once on 401, 403, 411, 440 or 500. Read the `disconnect` event. See [Reconnecting](concepts.html#reconnecting).

### It keeps getting code 440
Another process uses the same session. Run only one.

## Commands

### Commands are ignored
- Check the prefix.
- Messages older than 60 seconds are skipped. Check the server clock.
- Generated projects drop commands after 6 in 5 seconds.
- A cooldown without a message is silent.
- With `ignoreFromMe: true`, messages from the bot's own number are skipped.

### Owner commands say "owner-only"
Use the full JID in `owners`. Log `ctx.sender`, `ctx.senderPn` and `ctx.senderLid`, and add the one shown.

### The admin command fails in a private chat
`admin: true` means group admin, so it is always denied outside groups.

### !ping does nothing in a new project
See the [1.1.1 note](getting-started.html#option-a-generate-a-project).

## Installing and sending

### npm install fails on libsignal
Install Git and make sure GitHub is reachable.

### "Outbound rate limiter queue full"
More than 200 messages are waiting. Send less, or raise `rateLimit.maxQueueSize`.

### Buttons or tables do not show
The client does not support them. Offer a plain text fallback.

### Thumbnails are missing
Install `sharp` or `jimp`.

### "Cannot use import statement outside a module"
Add `"type": "module"` to `package.json`.

## Account

### Can my account be banned?
Yes. This is an unofficial protocol and rate limiting does not remove the risk. Use a spare number, message only people who expect it, and do not send in bulk.
