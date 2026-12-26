/**
 * plugin: location
 * ----------------
 * Contoh command kirim tombol interaktif dengan header lokasi (buttonLocation).
 */
export default function (bot) {
  bot.command("lokasi", async (ctx) => {
    await ctx.sendButtonLocation({
      text:      "Kunjungi kantor pusat kami untuk konsultasi langsung.",
      footer:    "Botify WA",
      title:     "Kantor Pusat",
      address:   "Jl. Sudirman No. 1, Jakarta",
      thumbnail: "https://placehold.co/600x400.jpg",
      buttons: [
        { id: "rute", text: "Lihat Rute 📍" },
        {
          id: "menu_layanan",
          text: "Pilih Menu 📋",
          type: "single_select",
          params: {
            title: "Menu Layanan",
            sections: [
              {
                title: "Daftar Layanan",
                rows: [
                  { id: "opt_1", title: "Customer Service", description: "Bantuan umum" },
                  { id: "opt_2", title: "Teknisi", description: "Bantuan teknis" },
                ],
              },
            ],
          },
        },
      ],
    });
  }, {
    category:    "Umum",
    description: "Kirim informasi lokasi dengan tombol interaktif",
    cooldown:    3_000,
  });
}
