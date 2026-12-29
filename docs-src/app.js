const $ = (s, el = document) => el.querySelector(s);
const root = document.documentElement;

$(".theme").onclick = () => {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
};

document.addEventListener("click", (e) => {
  const b = e.target.closest(".code button");
  if (!b) return;
  navigator.clipboard.writeText(b.closest(".code").querySelector("code").textContent.replace(/\n$/, ""))
    .then(() => (b.textContent = "Copied"), () => (b.textContent = "Press Ctrl+C"))
    .finally(() => setTimeout(() => (b.textContent = "Copy"), 1400));
});

const menu = $(".menu"), side = $(".side");
if (menu) {
  const set = (open) => { side.classList.toggle("open", open); menu.setAttribute("aria-expanded", open); };
  menu.onclick = () => set(!side.classList.contains("open"));
  $("main").addEventListener("click", () => set(false));
  $(".side a.on")?.scrollIntoView({ block: "nearest" });
}

const toc = [...document.querySelectorAll(".toc a")];
if (toc.length) {
  const spy = () => {
    let cur = toc[0];
    for (const a of toc) if (document.getElementById(a.hash.slice(1)).getBoundingClientRect().top < 140) cur = a;
    toc.forEach((a) => a.classList.toggle("on", a === cur));
  };
  addEventListener("scroll", spy, { passive: true }); spy();
}

const dlg = $("#search"), input = $("input", dlg), list = $("ul", dlg);
let sel = 0;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function search() {
  const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
  sel = 0;
  if (!words.length) { list.innerHTML = '<li class="none">Try “cooldown”, “sendButtons” or “440”.</li>'; return; }
  const hits = window.SEARCH.map((s) => {
    const h = s.h.toLowerCase(), t = (s.p + " " + s.t).toLowerCase();
    let score = 0;
    for (const w of words) {
      if (h.includes(w)) score += 10;
      else if (t.includes(w)) score += 1;
      else return null;
    }
    return { s, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 12);
  list.innerHTML = hits.map(({ s }) => {
    const i = Math.max(0, s.t.toLowerCase().indexOf(words[0]) - 30);
    return `<li><a href="${s.u}"><strong>${esc(s.h)}</strong><small>${esc(s.p)} · ${esc(s.t.slice(i, i + 110))}</small></a></li>`;
  }).join("") || '<li class="none">No results.</li>';
  list.querySelector("a")?.classList.add("sel");
}
const open = () => { dlg.showModal(); input.select(); search(); };
$(".search-btn").onclick = open;
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); dlg.open ? dlg.close() : open(); }
  else if (e.key === "/" && !dlg.open && !/INPUT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); open(); }
});
input.oninput = search;
input.onkeydown = (e) => {
  const a = [...list.querySelectorAll("a")];
  if (!a.length) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + a.length) % a.length;
    a.forEach((x, i) => x.classList.toggle("sel", i === sel));
    a[sel].scrollIntoView({ block: "nearest" });
  } else if (e.key === "Enter") { e.preventDefault(); a[sel].click(); }
};
dlg.onclick = (e) => { if (e.target === dlg || e.target.closest("a")) dlg.close(); };
