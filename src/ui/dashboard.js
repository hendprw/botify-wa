/**
 * dashboard.js
 * ------------
 * Lightweight, zero-dependency Web Dashboard GUI server for Botify WA.
 *
 * Uses Node.js built-in `http` + Server-Sent Events (SSE) to stream live
 * status, QR codes (rendered as crisp inline SVG), telemetry metrics,
 * command registry, and real-time logs directly to the browser.
 */

import http from "http";
import crypto from "crypto";
import { readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { qrToSvg } from "./qr-svg.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
let cachedDashboardHtml = null;

function getDashboardHtml() {
  if (!cachedDashboardHtml) {
    cachedDashboardHtml = readFileSync(resolve(__dirname, "./dashboard.html"), "utf8");
  }
  return cachedDashboardHtml;
}

function timingSafeTokenEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function parseCookieHeader(header) {
  const out = {};
  if (!header || typeof header !== "string") return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

function renderLoginHtml(errorMsg = "") {
  const errBlock = errorMsg
    ? `<p style="color:#f87171;font-size:13px;margin:0 0 12px">${errorMsg}</p>`
    : "";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Botify WA Dashboard — Login</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1020;color:#e5e7eb;font-family:system-ui,-apple-system,sans-serif}
  form{width:min(360px,90vw);padding:28px;border-radius:14px;background:#111827;border:1px solid #1f2937;box-shadow:0 20px 50px rgba(0,0,0,.45)}
  h1{margin:0 0 6px;font-size:20px}p.sub{margin:0 0 18px;font-size:13px;color:#9ca3af}
  input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #374151;background:#0b1020;color:#f9fafb;font-size:14px;margin-bottom:12px}
  button{width:100%;padding:10px;border:0;border-radius:8px;background:#6366f1;color:#fff;font-weight:600;font-size:14px;cursor:pointer}
  button:hover{background:#4f46e5}
</style></head><body>
<form method="GET" action="/">
  <h1>Botify WA Dashboard</h1>
  <p class="sub">Enter your dashboard token to continue.</p>
  ${errBlock}
  <input type="password" name="token" placeholder="Dashboard token" required autofocus>
  <button type="submit">Sign in</button>
</form></body></html>`;
}

export class WebDashboard {
  /**
   * @param {import('../Bot.js').Bot} bot
   * @param {{ port?: number, host?: string, token?: string }} [opts]
   */
  constructor(bot, opts = {}) {
    this.bot = bot;
    this.port = opts.port ?? 3000;
    this.host = opts.host ?? "127.0.0.1";
    this.token = typeof opts.token === "string" && opts.token.length > 0 ? opts.token : null;
    /** @type {http.Server | null} */
    this.server = null;
    /** @type {Set<http.ServerResponse>} */
    this._clients = new Set();
    this._heartbeat = null;
    this._lastQrKey = null;
    this._lastQrSvg = null;
    this._restarting = false;
    this.url = null;
  }

  /**
   * Start listening for HTTP and SSE dashboard requests.
   * @returns {Promise<string>} The live dashboard URL.
   */
  async start() {
    if (this.server) return this.url;

    // Without a token, dashboard has no login so it must never be reachable from the network.
    if (!this.token && !["127.0.0.1", "localhost", "::1"].includes(this.host)) {
      throw new Error("Dashboard may only listen on a loopback address unless `token` is configured.");
    }

    this.server = http.createServer((req, res) => {
      this._handleRequest(req, res).catch((err) => {
        if (!res.headersSent) {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err?.message || "Internal error" }));
        }
      });
    });

    await new Promise((resolvePromise, rejectPromise) => {
      this.server.once("error", rejectPromise);
      this.server.listen(this.port, this.host, () => {
        this.server.off("error", rejectPromise);
        resolvePromise();
      });
    });

    const addr = this.server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : this.port;
    const displayHost = this.host === "0.0.0.0" ? "localhost" : this.host;
    this.url = `http://${displayHost}:${actualPort}`;

    // Periodic lightweight telemetry push (uptime, memory, cache size)
    this._heartbeat = setInterval(() => {
      if (this._clients.size > 0) {
        this.broadcastStatus();
      }
    }, 2000);
    if (this._heartbeat.unref) this._heartbeat.unref();

    return this.url;
  }

  /** Gracefully shut down the HTTP server and close SSE clients. */
  async stop() {
    if (this._heartbeat) {
      clearInterval(this._heartbeat);
      this._heartbeat = null;
    }
    for (const res of this._clients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    this._clients.clear();

    if (this.server) {
      const srv = this.server;
      this.server = null;
      this.url = null;
      await new Promise((r) => srv.close(r));
    }
  }

  /** Broadcast updated bot status + telemetry to all connected GUI tabs. */
  broadcastStatus() {
    if (this._clients.size === 0) return;
    this._broadcast("status", this._buildStatusPayload());
  }

  /** Broadcast a new log entry to all connected GUI tabs. */
  broadcastLog(entry) {
    if (this._clients.size === 0) return;
    this._broadcast("log", entry);
  }

  _broadcast(event, data) {
    if (this._clients.size === 0) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this._clients) {
      try {
        res.write(payload);
      } catch {
        this._clients.delete(res);
      }
    }
  }

  _buildStatusPayload() {
    const snap = this.bot.getStatusSnapshot();
    let qrSvg = null;
    if (snap.status === "qr" && snap.qr) {
      if (this._lastQrKey !== snap.qr) {
        this._lastQrKey = snap.qr;
        this._lastQrSvg = qrToSvg(snap.qr);
      }
      qrSvg = this._lastQrSvg;
    } else {
      this._lastQrKey = null;
      this._lastQrSvg = null;
    }
    return {
      ...snap,
      nodeVersion: process.version,
      qrSvg,
      qr: undefined, // send cached SVG instead of raw string
    };
  }

  async _handleRequest(req, res) {
    // Block DNS rebinding and cross-site requests from other web pages.
    const host = String(req.headers.host || "");
    const origin = req.headers.origin;
    const isLoopbackHost = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(host);
    const badHost = !this.token && !isLoopbackHost;
    const badOrigin = origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`;
    const badType =
      req.method === "POST" &&
      !String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json");
    if (badHost || badOrigin || badType) {
      res.writeHead(403, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Forbidden" }));
      return;
    }

    const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = urlObj.pathname;

    // Optional token authentication (Bearer header, x-botify-token, cookie, or ?token=).
    if (this.token) {
      const authHeader = String(req.headers.authorization || "");
      const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
      const headerToken = String(req.headers["x-botify-token"] || "");
      const queryToken = urlObj.searchParams.get("token") || "";
      const cookies = parseCookieHeader(req.headers.cookie);
      const cookieToken = cookies.botify_token || "";

      const candidate = bearer || headerToken || queryToken || cookieToken;
      const authorized = candidate.length > 0 && timingSafeTokenEqual(candidate, this.token);

      if (queryToken && authorized && req.method === "GET" && pathname === "/") {
        res.writeHead(302, {
          "Set-Cookie": `botify_token=${encodeURIComponent(this.token)}; HttpOnly; SameSite=Strict; Path=/`,
          Location: "/",
        });
        res.end();
        return;
      }

      if (!authorized) {
        if (req.method === "GET" && pathname === "/") {
          res.writeHead(401, { "Content-Type": "text/html; charset=utf-8" });
          res.end(renderLoginHtml(queryToken ? "Invalid token." : ""));
          return;
        }
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Unauthorized" }));
        return;
      }
    }

    if (req.method === "GET" && pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(getDashboardHtml());
      return;
    }

    if (req.method === "GET" && pathname === "/api/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(this._buildStatusPayload()));
      return;
    }

    if (req.method === "GET" && pathname === "/api/commands") {
      const grouped = this.bot.plugins.listByCategory();
      const categories = {};
      for (const [cat, cmds] of grouped.entries()) {
        categories[cat] = cmds;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ prefix: this.bot.options.prefix, categories }));
      return;
    }

    if (req.method === "GET" && pathname === "/api/logs") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(this.bot.getRecentLogs(200)));
      return;
    }

    if (req.method === "GET" && pathname === "/api/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      });
      res.write(`event: status\ndata: ${JSON.stringify(this._buildStatusPayload())}\n\n`);
      this._clients.add(res);
      req.on("close", () => this._clients.delete(res));
      return;
    }

    if (req.method === "POST" && pathname === "/api/control") {
      const body = await this._readJsonBody(req);
      if (body.action === "clearLogs") {
        this.bot.clearLogs();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (body.action === "restart") {
        if (this._restarting) {
          res.writeHead(429, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Reconnect already in progress" }));
          return;
        }
        this._restarting = true;
        try {
          this.bot._recordLog("warn", "Dashboard triggered WhatsApp reconnect...");
          await this.bot.stop({ keepDashboard: true, keepCli: true });
          await this.bot.start();
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        } finally {
          this._restarting = false;
        }
        return;
      }
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unknown action" }));
      return;
    }

    if (req.method === "POST" && pathname === "/api/send") {
      const body = await this._readJsonBody(req);
      if (!this.bot.sock || this.bot._status !== "online") {
        res.writeHead(503, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "WhatsApp socket is not connected yet." }));
        return;
      }
      const rawTarget = String(body.to || "").trim();
      if (!rawTarget) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Target phone or JID is required." }));
        return;
      }
      const jid = rawTarget.includes("@")
        ? rawTarget
        : `${rawTarget.replace(/[^0-9]/g, "")}@s.whatsapp.net`;

      if (body.mode === "buttonLocation") {
        await this.bot.sock.sendMessage(jid, {
          buttonLocation: {
            text: body.text || "Location Card",
            footer: "Botify WA Dashboard",
            title: body.title || "Location",
            address: body.address || "",
            thumbnail: /^https?:\/\//i.test(body.thumbnail || "") ? body.thumbnail : undefined,
            buttons: [{ id: "ok", text: "OK" }],
          },
        });
      } else {
        await this.bot.sock.sendMessage(jid, { text: String(body.text || "") });
      }

      this.bot._recordLog("event", `Dashboard sent ${body.mode || "text"} to ${jid}`);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, jid }));
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  }

  _readJsonBody(req) {
    return new Promise((resolvePromise, rejectPromise) => {
      let data = "";
      let rejected = false;
      req.on("data", (chunk) => {
        if (rejected) return;
        data += chunk;
        if (data.length > 1024 * 64) {
          rejected = true;
          req.destroy();
          rejectPromise(new Error("Payload too large"));
        }
      });
      req.on("end", () => {
        if (rejected) return;
        try {
          resolvePromise(data ? JSON.parse(data) : {});
        } catch {
          rejectPromise(new Error("Invalid JSON body"));
        }
      });
      req.on("error", (err) => {
        if (!rejected) rejectPromise(err);
      });
    });
  }
}
