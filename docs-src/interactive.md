# Buttons, lists and polls

Interactive messages, contacts, locations and more.

!!! warning "Client support varies"
    Some of these do not display on every WhatsApp client. Always offer a typed command as a fallback.

## Buttons

```js
await ctx.sendButtons({ title: "Choose one", footer: "botify-wa" }, [
  { type: "reply", text: "Ping", id: "!ping" },
  { type: "url",   text: "Website", url: "https://example.com" },
  { type: "copy",  text: "Copy code", code: "ABC123" },
]);
```

Content fields: `title` (body text), `header`, `subtitle`, `footer`, one of `image` / `video` / `document` / `location`, `thumbnail`, `thumbnailWidth` (default 192), `mentions`.

Button types are `reply`, `url`, `copy` and `list` (with `sections`). Raw `{ name, buttonParamsJson }` objects are passed through.

### How taps work

A tapped button's `id` becomes a command. The prefix is optional: `id: "ping"` and `id: "!ping"` both run `ping`. Words after it become `args`, so `id: "buy 42"` runs `buy` with `["42"]`.

!!! danger "Check permissions on the command"
    A tap is ordinary input. Protect sensitive actions with `owner` or `admin`, not by only showing the button to some people.

## List menu

```js
await ctx.sendListMenu(
  { title: "Menu", buttonText: "Open", footer: "Pick one" },
  [
    { title: "General", rows: [
      { id: "ping", title: "Ping", description: "Check the bot" },
      { id: "menu", title: "All commands" },
    ] },
  ],
);
```

## Location card with buttons

```js
await ctx.sendButtonLocation({
  text: "Visit us",
  title: "Head office",
  address: "Jl. Sudirman No. 1, Jakarta",
  latitude: -6.2,
  longitude: 106.8166,
  thumbnail: "https://placehold.co/600x400.jpg",
  buttons: [{ id: "route", text: "Directions" }],
}, { quoted: ctx.raw });
```

This method does not quote unless you pass `quoted`.

## Polls

```js
await ctx.sendPoll({ name: "Lunch?", options: ["Yes", "No"], selectableCount: 1 });

await ctx.sendPollResult({
  name: "Lunch?",
  votes: [
    { optionName: "Yes", optionVoteCount: 7 },
    { optionName: "No", optionVoteCount: 2 },
  ],
});
```

Votes arrive as `pollUpdate` messages. botify-wa has no helper to decrypt or count them.

## Location and contacts

```js
await ctx.sendLocation({ latitude: -6.2, longitude: 106.8166, name: "Jakarta" });

await ctx.sendContact([
  { name: "Support", number: "628123456789", organization: "Acme" },
]);
```

## Event, product, payment

```js
const start = Math.floor(Date.now() / 1000) + 86400;   // Unix seconds
await ctx.sendEvent({ name: "Meetup", description: "Monthly", startTime: start, endTime: start + 3600 });

await ctx.sendProduct({
  productId: "123",
  title: "Coffee",
  description: "250 g",
  thumbnail: "./coffee.jpg",
  priceAmount1000: 75000 * 1000,
  currencyCode: "IDR",
});

await ctx.sendPayment({ amount: 10000 * 1000, currency: "IDR", note: "Invoice 12" });
```

!!! warning "Money is multiplied by 1000"
    `amount` and `priceAmount1000` are in thousandths. Rp10,000 is `10000000`.

Products and payment requests depend on account type and region and may not render.

## Status mention

```js
await ctx.sendStatusMention({ text: "Thanks!" }, ["628123456789@s.whatsapp.net"]);
```

This posts a Status that highlights the listed contacts. It is **not** rate limited.
