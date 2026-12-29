# Bot API

The `Bot` class and plugin functions.

## new Bot(options)

Reads `config.bt` from `options.configDir` (default: current directory), then applies `options` on top. See [Configuration](configuration.html).

## Methods

| Method | Returns | Description |
|---|---|---|
| `command(name, handler, options)` | `CommandBuilder` | Register a command; `.sub()` adds sub-commands |
| `use(fn)` | `Bot` | Add middleware |
| `on(event, fn)` / `off(event, fn)` | `Bot` | Add or remove a listener |
| `onError(fn)` | `Bot` | Add an error handler |
| `start()` | `Promise<socket>` | Start UI and dashboard, load the session, connect |
| `stop(options)` | `Promise<void>` | Close everything. `keepCli` / `keepDashboard` only restart the socket |
| `log(level, message)` | entry | Levels: `info`, `success`, `warn`, `error`, `cmd`, `event` |
| `getStatusSnapshot()` | object | See below |
| `getRecentLogs(limit = 50)` | array | `{ time, level, message }`; 250 are kept |
| `clearLogs()` | | Empty the log |

`start()` resolves when the socket is created, not when it is connected. Use `ready`.

## Properties

| Property | Description |
|---|---|
| `options` | The effective configuration |
| `sock` | Current socket, or `null` |
| `plugins` | The `PluginManager` |
| `cli`, `dashboard` | UI instances, or `null` |

## Status snapshot

| Field | Description |
|---|---|
| `status` | `offline`, `connecting`, `qr`, `online`, `reconnecting`, `stopped` |
| `qr` | Raw pairing string or `null` |
| `uptimeMs`, `commandCount`, `dashboardUrl` | |
| `user` | `{ id, name }` or `null` |
| `stats` | `messagesReceived`, `commandsExecuted`, `errors` |
| `engine` | `activePartitions`, `groupCacheSize` |
| `memory` | `heapUsed`, `rss` |
| `config` | `prefix`, `concurrency`, `antiSpam`, `defaultCooldown`, `sessionPath`, `logLevel` |

`commandsExecuted` also counts unknown and blocked commands.

## PluginManager

| Method | Description |
|---|---|
| `has(name)` | Is a name or alias registered? |
| `list()` | Commands with their `subcommands` |
| `listByCategory()` | `Map<category, command[]>` |
| `dispatch(name, ctx)` | Returns `{ status: "ok" \| "not_found" \| "stopped" \| "error" }` |

## loadPlugins(bot, dir, options)

`dir` defaults to `"./plugins"`. `options.recursive` scans subfolders. Returns `{ loaded, failed }`.

## Pairing without a QR code

botify-wa does not wrap pairing codes. The vendored socket has `requestPairingCode(phoneNumber)`; this route has not been tested with botify-wa.
