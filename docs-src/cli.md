# Command line and terminal

## npx botify-wa

| Command | Description |
|---|---|
| `build <name>` | Create a project |
| `start [--port 3000]` | Start the current folder with the dashboard |
| `version` (`-v`) | Print the version |
| `help` (`-h`) | Show help |

`start` creates its own `Bot`: it reads `config.bt` and loads `./plugins` (not subfolders), but **does not run your `index.js`**. It also uses port 3000 unless `--port` is given, ignoring the port in `config.bt`.

## Terminal commands

Available while the bot runs in an interactive terminal.

| Command | Aliases | Description |
|---|---|---|
| `/help` | `/?` | List commands |
| `/status` | `/stats` | Connection, uptime, memory |
| `/plugins` | `/commands` | Registered bot commands |
| `/logs` | | Last 12 log entries |
| `/qr` | | Show the pairing code again |
| `/dashboard` | `/gui`, `/web` | Dashboard URL |
| `/restart` | `/reconnect` | Reconnect |
| `/clear` | `/cls` | Redraw |
| `/quit` | `/exit` | Stop the bot |

Turn the interface off with `cli: { enabled: false }`.
