/**
 * plugin: location
 * ----------------
 * Contoh command buttonLocation dengan thumbnail dan single_select.
 */
export default function (bot) {
  bot.command("lokasi", async (ctx) => {
    await ctx.sendButtonLocation({
      text: "Kantor kami",
      footer: "Raiden",
      title: "Kantor Pusat",
      address: "Jl. Contoh No. 1",
      thumbnail: "https://example.com/peta.jpg",
      buttons: [
        { id: "rute", text: "Rute" },
        { id: "menu", text: "Menu", type: "single_select", params: { title: "Menu", sections: [] } },
      ],
    });
  }, {
    category: "Umum",
    description: "Kirim buttonLocation",
    cooldown: 2_000,
  });
}
