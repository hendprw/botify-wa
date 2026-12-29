# Security and changelog

## Security notice

- Versions 1.0.0 and earlier made the connected account follow a channel without asking. The behavior came from upstream code and has been removed.
- Versions 1.1.0 and earlier shipped a dashboard that accepted requests from other websites.

Use **1.1.1 or later**. If you ran 1.0.0 or earlier, check your followed channels and unfollow `120363400911374213@newsletter` if you do not recognize it.

## Hardening checklist

- Keep `session/` private and out of Git and container images.
- Validate user input before using it as a path, URL or shell argument.
- Put `owner: true` on anything that changes the server.
- Never add an `eval` or shell command for chat users.
- Keep the dashboard local.
- Avoid logging more personal data than you need.

## Known issues in 1.1.1

| Issue | Workaround |
|---|---|
| Generated `ping.js` registers `info`, so there is no `!ping` | [Replace the file](getting-started.html#option-a-generate-a-project) |
| `{remaining}` is not replaced in cooldown messages | Use a function in code |
| Generated `onError` reads `ctx.command` without `?.` | Use `ctx?.command` |
| `[plugins] dir` in `config.bt` has no effect | Change the path in `index.js` |
| `botify-wa start` ignores the configured dashboard port | Pass `--port` |

## Changelog

### 1.2.2
- Fixed `Bot.start()` not forwarding `options.dashboard.token` to `WebDashboard`.

### 1.2.1
- Re-release to publish cleanly to npm after `v1.2.0` tag conflict.

### 1.2.0
- Added TypeScript definitions (`types/index.d.ts`) registered via `package.json` `types` and `exports`.
- Added optional token authentication (`dashboard.token` / `[dashboard] token`) with timing-safe verification, login page, Bearer header, and `HttpOnly; SameSite=Strict` cookie support.
- Added plugin hot-reload support via `loadPlugins(bot, dir, { watch: true, onReload })`.

### 1.1.3
- Added `USyncUsernameProtocol` and `USyncQuery.withUsernameProtocol()` for WhatsApp username queries.
- Added experimental `rich-webui` (`buildWebuiMessage`, `sendInlineWebUI`) and `a2ui` (`A2UI`, `sendA2UIWidget`) builders.
- Added `anchor-guard` (`detectBug`, `createAnchorGuard`, `createAntiBugGuard`) for anti force-close and burst protection.
- Added `media-processor` (`resizeImage`, `convertToWhatsAppVideo`, `convertToOpusAudio`, `getVideoThumbnail`, `probeMedia`, `getMp4Duration`) with lazy dynamic imports.

### 1.1.2
- Updated `axios`, `ws`, `sharp` (optional peer), `music-metadata`, and `protobufjs` ranges to resolve all runtime CVEs (`npm audit --omit=dev`: 0 vulnerabilities).

### 1.1.1
- The dashboard rejects cross-origin requests and foreign host names, and only listens on loopback addresses.
- Dashboard thumbnails must be `http` or `https` URLs.
- `libsignal` is pinned to a specific commit.
- Leftover auto-follow code and types were removed.

### 1.1.0
- The automatic channel follow no longer runs. The dashboard in this version is not protected against cross-site requests.

### 1.0.0 and earlier
- Do not use.

## License

MIT. See [LICENSE](https://github.com/hendprw/botify-wa/blob/main/LICENSE). `vendor/core/` comes from Baileys; see [THIRD_PARTY_NOTICES.md](https://github.com/hendprw/botify-wa/blob/main/THIRD_PARTY_NOTICES.md).
