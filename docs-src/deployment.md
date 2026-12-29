# Deployment

Run the bot around the clock.

!!! note
    These are starting points. Test them on your own server.

## Before you deploy

- Pair once, then keep `session/` on persistent storage.
- Run **one** instance per session. A second one causes code 440.
- Turn the interactive prompt off: `cli: { interactive: false }`.
- Keep the dashboard off unless you need it; `npx botify-wa build` turns it on.

## PM2

```bash
npm install -g pm2
pm2 start index.js --name my-bot
pm2 save
pm2 startup
pm2 logs my-bot      # the QR code appears here on first run
```

## systemd

```ini
# /etc/systemd/system/my-bot.service
[Unit]
Description=WhatsApp bot
After=network-online.target

[Service]
User=bot
WorkingDirectory=/srv/my-bot
ExecStart=/usr/bin/node index.js
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

## Docker

```dockerfile
FROM node:22-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
CMD ["node", "index.js"]
```

```bash
docker build -t my-bot .
docker run -it -v "$PWD/session:/app/session" my-bot
```

Add `session` and `node_modules` to `.dockerignore`, or the login is baked into the image.

## Exit when the bot gives up

The process can stay alive after the bot stops reconnecting. Exit so your supervisor notices:

```js
bot.on("disconnect", ({ willReconnect }) => {
  if (!willReconnect) process.exit(1);
});
```

For codes 401 and 500 a restart will not help: delete `session/` and pair again.

## View a remote dashboard

The dashboard only listens on loopback. From your computer use an SSH tunnel:

```bash
ssh -L 3000:127.0.0.1:3000 user@your-server
```

Then open `http://127.0.0.1:3000`.
