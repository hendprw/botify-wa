# Configuration

Set options in code or in `config.bt`. Code wins.

## All options

| `new Bot()` | `config.bt` | Default |
|---|---|---|
| `prefix` | `[bot] prefix` | `"!"` |
| `sessionPath` | `[bot] session_path` | `"./session"` |
| `logLevel` | `[bot] log_level` | `"error"` |
| `printQR` | `[bot] print_qr` | `true` |
| `owners` | `[bot] owners` | `[]` |
| `concurrency` | `[bot] concurrency` | `16` |
| `ignoreOldMessages` | `[bot] ignore_old_messages` | `true` |
| `maxMessageAgeSec` | `[bot] max_message_age_sec` | `60` |
| `ignoreFromMe` | `[bot] ignore_from_me` | `false` |
| `reconnectBaseDelay` | `[reconnect] base_delay` | `1000` |
| `reconnectMaxDelay` | `[reconnect] max_delay` | `30000` |
| `maxReconnectAttempts` | `[reconnect] max_attempts` | `12` |
| `defaultCooldown` | `[cooldown] default` | `0` |
| `cooldownMessage` | `[cooldown] message` | silent |
| `antiSpam.enabled` | `[anti_spam] enabled` | `false` |
| `antiSpam.windowMs` | `[anti_spam] window_ms` | `5000` |
| `antiSpam.maxMessages` | `[anti_spam] max_messages` | `5` |
| `antiSpam.message` | `[anti_spam] message` | a short warning |
| `permissionMessages.owner` | `[permission] owner_message` | English text |
| `permissionMessages.admin` | `[permission] admin_message` | English text |
| `logger.enabled` | `[logger] enabled` | `true` |
| `logger.showPn` | `[logger] show_pn` | `true` |
| `logger.format`, `logger.logFn` | code only | built in |
| `rateLimit.enabled` | `[rate_limit] enabled` | `true` |
| `rateLimit.globalPerMinute` | `[rate_limit] global_per_minute` | `35` |
| `rateLimit.burst` | `[rate_limit] burst` | `6` |
| `rateLimit.perChatMinDelayMs` | `[rate_limit] per_chat_min_delay_ms` | `550` |
| `rateLimit.jitterMs` | `[rate_limit] jitter_ms` | `350` |
| `rateLimit.maxQueueSize` | `[rate_limit] max_queue_size` | `200` |
| `cli.enabled` | `[cli] enabled` | `true` |
| `cli.interactive` | `[cli] interactive` | `true` in a terminal |
| `cli.clearOnStart` | `[cli] clear_on_start` | `false` |
| `dashboard.enabled` | `[dashboard] enabled` | `false` |
| `dashboard.port` | `[dashboard] port` | `3000` |
| `dashboard.host` | `[dashboard] host` | `"127.0.0.1"` |
| `socketConfig` | code only | `{}` |
| `configDir` | code only | current directory |

`socketConfig` is merged into the socket settings; `auth` cannot be replaced.

## config.bt format

```ini
# comments start with #
[bot]
prefix = "."
owners = ["628123456789@s.whatsapp.net"]

[anti_spam]
enabled      = true
max_messages = 6
```

Values may be strings, numbers, `true`/`false` or one-line arrays. Unknown keys and malformed lines are **ignored without a warning**, so check spelling. Escapes such as `\n` are not converted. The `[plugins] dir` key in the template is not read.

## Projects from the generator

Their `config.bt` differs from the library defaults: anti-spam is on (6 per 5 s) and the dashboard is enabled.

## Environment variables

botify-wa reads none for configuration. Pass them yourself:

```js
const bot = new Bot({
  prefix: process.env.PREFIX ?? "!",
  owners: process.env.OWNERS?.split(",") ?? [],
});
```
