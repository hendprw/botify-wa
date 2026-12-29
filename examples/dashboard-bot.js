/**
 * dashboard-bot.js
 * ----------------
 * Contoh menjalankan Botify dengan:
 *   1. Interface CLI ala Gemini CLI (gradient splash + interactive /commands)
 *   2. Web Dashboard GUI real-time di http://127.0.0.1:3000
 *
 * Cara jalankan:
 *   node examples/dashboard-bot.js
 */
import { Bot } from "../src/index.js";

const bot = new Bot({
  prefix: "!",
  cli: {
    enabled: true,
    interactive: true,
  },
  dashboard: {
    enabled: true,
    port: 3000,
    host: "127.0.0.1",
  },
});

bot.command("ping", async (ctx) => {
  await ctx.reply("🏓 Pong! Botify Engine aktif.");
}, {
  category: "Umum",
  description: "Cek latensi & status bot",
  cooldown: 2_000,
});

bot.command("lokasi", async (ctx) => {
  await ctx.sendButtonLocation({
    text: "Kantor pusat Botify WA",
    footer: "Botify WA",
    title: "Kantor Pusat",
    address: "Jl. Contoh No. 1, Jakarta",
    buttons: [
      { id: "rute", text: "Lihat Rute 📍" },
      { id: "menu", text: "Menu", type: "single_select", params: { title: "Menu", sections: [] } },
    ],
  });
}, {
  category: "Umum",
  description: "Kirim kartu lokasi dengan tombol interaktif",
});

await bot.start();
