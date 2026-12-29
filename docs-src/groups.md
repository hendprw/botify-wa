# Actions and groups

React, edit, pin, forward, and work with group admins.

## Message actions

| Method | What it does |
|---|---|
| `ctx.react("👍")` | React to the incoming message |
| `ctx.removeReaction()` | Remove the reaction |
| `ctx.reply()` then `ctx.editMessage(sent, content)` | Edit your own message |
| `ctx.deleteMessage(sent)` | Delete for everyone |
| `ctx.delete()` | Delete the incoming message (bot must be group admin) |
| `ctx.edit(text)` | Edit the incoming message; only works if it is your own |
| `ctx.pin(seconds)` / `ctx.unpin()` | Pin or unpin, default 24 hours |
| `ctx.star(true)` | Star or unstar |
| `ctx.forward(jid)` | Forward to another chat |

## Group helpers

```js
ctx.isGroup;                  // boolean
await ctx.getGroupName();     // string or null
await ctx.isGroupAdmin();     // is the sender admin?
await ctx.isBotAdmin();       // is the bot admin?
await ctx.groupAdmins();      // JIDs
await ctx.describeChat();     // 'group "Name"', "private chat", …
```

Outside a group, or if metadata cannot be fetched, they return `false`, `null` or `[]`.

## Moderation

botify-wa has no member-management wrappers. Use the underlying socket:

```js
bot.command("kick", async (ctx) => {
  if (!(await ctx.isBotAdmin())) return ctx.reply("Make me an admin first.");

  const target = ctx.mentions[0] ?? ctx.quoted?.sender;
  if (!target) return ctx.reply("Mention or reply to the member.");

  await ctx.sock.groupParticipantsUpdate(ctx.from, [target], "remove");
  await ctx.reply("Removed.");
}, { admin: true });
```

The same call accepts `"add"`, `"promote"` and `"demote"`.

!!! note "The generated admin plugin only pretends"
    `!admin ban` and `!admin kick` in a new project reply with an example message and remove nobody.

## Welcome new members

```js
bot.on("ready", (sock) => {
  sock.ev.on("group-participants.update", async ({ id, participants, action }) => {
    if (action !== "add") return;
    const jids = participants.map((p) => (typeof p === "string" ? p : p.id));
    await sock.sendMessage(id, {
      text: "Welcome " + jids.map((j) => "@" + j.split("@")[0]).join(" "),
      mentions: jids,
    });
  });
});
```

`ready` fires with a **new socket** after every reconnect, so attaching the listener there keeps it working without duplicates.
