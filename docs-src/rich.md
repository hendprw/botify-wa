# Rich content

Tables, code blocks and inline links in the style of AI responses.

!!! warning "Experimental by nature"
    These use WhatsApp's bot-response format through the unofficial protocol. They appear as forwarded AI messages, may not render on every client, **bypass the rate limiter**, and could stop working at any time.

## Tables

```js
await ctx.sendTable("Prices", ["Item", "Price"], [["Coffee", "25k"], ["Tea", "15k"]], {
  headerText: "Today",
  footer: "Taxes included",
});
```

`sendTableV2` takes a compact form: title, headers joined by `|`, rows joined by `;;`.

```js
await ctx.sendTableV2(["Prices", "Item | Price", "Coffee | 25k;;Tea | 15k"]);
```

## Key/value list

```js
await ctx.sendRichList("Server", [["CPU", "12%"], ["RAM", "340 MB"]]);
```

## Code blocks

```js
await ctx.sendCodeBlock("const x = 1;", { language: "javascript", title: "Example" });
await ctx.sendCodeBlockV2("print('hi')", { language: "python" });
```

`sendCodeBlock` highlights JavaScript, TypeScript and Python. `sendCodeBlockV2` highlights JavaScript, Python, Go, Lua and Bash.

## Inline links

```js
await ctx.sendLink("See {{IE_0}}the docs{{/IE_0}}.", ["https://example.com"]);

await ctx.sendLinkV2("Source: {{IE_0}}report{{/IE_0}}", [
  { url: "https://example.com", displayName: "Report", sourceDisplayName: "Example" },
]);
```

The number in `IE_N` is the position in the link array, starting at 0.

## Build your own

```js
import { RichSubMessageType } from "botify-wa";

await ctx.sendRichMessage([
  { messageType: RichSubMessageType.TEXT, messageText: "Hello" },
  { messageType: RichSubMessageType.TABLE, tableMetadata: {
    title: "T",
    rows: [{ items: ["a", "b"], isHeading: true }, { items: ["1", "2"] }],
  } },
]);
```

All rich methods accept `quoted: false`.
