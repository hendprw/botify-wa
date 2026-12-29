# Web dashboard

A local page with the QR code, status, logs, commands and a send form.

```js
const bot = new Bot({ dashboard: { enabled: true, port: 3000 } });
```

Open `http://127.0.0.1:3000`. `start()` fails if the port is taken.

!!! danger "There is no login"
    It only listens on `127.0.0.1`, `localhost` or `::1` and rejects cross-origin requests, but any program or user on the machine can use it. Do not expose it through a reverse proxy.

## HTTP API

| Method | Path | Description |
|---|---|---|
| GET | `/api/status` | Status snapshot with `nodeVersion` and `qrSvg` |
| GET | `/api/commands` | `{ prefix, categories }` |
| GET | `/api/logs` | Up to 200 entries |
| GET | `/api/events` | Server-sent events: `status`, `log` |
| POST | `/api/control` | `{"action":"restart"}` or `{"action":"clearLogs"}` |
| POST | `/api/send` | Send a message |

POST requests need `Content-Type: application/json`. Bodies are limited to 64 KB.

```bash
curl -X POST http://127.0.0.1:3000/api/send \
  -H "Content-Type: application/json" \
  -d '{"to":"628123456789","text":"Hi"}'
```

`to` is a number or a JID. Add `"mode":"buttonLocation"` with `title`, `address` and `thumbnail` (http URL) for a location card.

| Status | Meaning |
|---|---|
| 400 | Missing target or unknown action |
| 403 | Wrong host, origin or content type |
| 429 | A reconnect is already running |
| 503 | Not connected |
