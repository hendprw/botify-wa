#!/usr/bin/env python3
"""Build ../docs from the Markdown files here:  pip install markdown pygments && python build.py"""
import html, json, re
from pathlib import Path
import markdown
from pygments.formatters import HtmlFormatter

SRC = Path(__file__).parent
OUT = SRC.parent / "docs"

NAV = [
    ("Start", [("getting-started", "Getting started"), ("concepts", "How it works")]),
    ("Guides", [("commands", "Commands"), ("middleware", "Middleware"), ("plugins", "Plugins"),
                ("receiving", "Receiving messages"), ("sending", "Text and media"),
                ("interactive", "Buttons, lists and polls"), ("rich", "Rich content"),
                ("groups", "Actions and groups"), ("events", "Events and errors"),
                ("recipes", "Recipes"), ("deployment", "Deployment")]),
    ("Reference", [("api-bot", "Bot API"), ("api-context", "Context API"), ("configuration", "Configuration"),
                   ("cli", "Command line"), ("dashboard", "Web dashboard"), ("api-utilities", "Utilities and exports")]),
    ("Help", [("faq", "Troubleshooting"), ("security", "Security and changelog")]),
]
PAGES = [(s, t, g) for g, items in NAV for s, t in items]
LANG = {"js": "JavaScript", "bash": "Terminal", "ini": "config.bt / INI", "text": "Text", "dockerfile": "Dockerfile"}

def head(title, desc, cls):
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title><meta name="description" content="{html.escape(desc)}"><link rel="icon" href="assets/icon.svg">
<script>try{{var t=localStorage.getItem("theme");if(t)document.documentElement.dataset.theme=t}}catch(e){{}}</script>
<link rel="stylesheet" href="style.css"></head><body class="{cls}">'''

def header(menu):
    b = '<button class="icon menu" aria-label="Open navigation" aria-expanded="false">☰</button>' if menu else ""
    return f'''<header>{b}<a class="brand" href="index.html"><img class="l" src="assets/logo-light.svg" alt="botify-wa"><img class="d" src="assets/logo-dark.svg" alt="botify-wa"></a><span class="ver">v1.1.1</span><span class="sp"></span>
<button class="search-btn" aria-label="Search"><span>Search</span><kbd>Ctrl K</kbd></button>
<nav><a href="getting-started.html">Docs</a><a href="api-context.html">API</a><a href="https://github.com/hendprw/botify-wa">GitHub</a><a href="https://www.npmjs.com/package/botify-wa">npm</a></nav>
<button class="icon theme" aria-label="Switch theme">◐</button></header>'''

TAIL = '''<dialog id="search"><input type="search" placeholder="Search the docs…" aria-label="Search the docs" autocomplete="off"><ul></ul></dialog>
<script src="search-index.js"></script><script src="app.js"></script></body></html>'''

def render(text):
    # fenced blocks may sit inside admonitions, so use superfences-free handling
    blocks = []
    def stash(m):
        indent, lang, code = m.group(1), m.group(2) or "text", m.group(3)
        code = "\n".join(l[len(indent):] for l in code.split("\n"))
        from pygments import highlight
        from pygments.lexers import get_lexer_by_name
        hi = highlight(code, get_lexer_by_name(lang), HtmlFormatter(nowrap=True))
        blocks.append(f'<figure class="code"><figcaption><span>{LANG.get(lang, lang)}</span><button type="button">Copy</button></figcaption><pre><code>{hi}</code></pre></figure>')
        return f"{indent}CODEBLOCK{len(blocks)-1}X"
    text = re.sub(r"^([ \t]*)```(\w*)\n(.*?)\n[ \t]*```[ \t]*$", stash, text, flags=re.M | re.S)
    md = markdown.Markdown(extensions=["tables", "admonition", "toc", "sane_lists"],
                           extension_configs={"toc": {"toc_depth": "2-3"}})
    out = md.convert(text)
    out = re.sub(r"(?:<p>)?CODEBLOCK(\d+)X(?:</p>)?", lambda m: blocks[int(m.group(1))], out)
    out = out.replace("<table>", '<div class="tw"><table>').replace("</table>", "</table></div>")
    return out, md.toc_tokens

def sections(body, slug, title):
    parts = re.split(r'(?=<h[23] id=")', body)
    for part in parts:
        m = re.match(r'<h[23] id="([^"]+)">(.*?)</h[23]>', part)
        heading = html.unescape(re.sub("<[^>]+>", "", m.group(2))) if m else title
        plain = re.sub(r"<figcaption>.*?</figcaption>", " ", part, flags=re.S)
        plain = re.sub(r"<span[^>]*>|</span>", "", plain)
        plain = " ".join(html.unescape(re.sub("<[^>]+>", " ", plain)).split())
        yield {"u": f"{slug}.html" + (f"#{m.group(1)}" if m else ""), "p": title, "h": heading, "t": plain}

index = []
for i, (slug, title, group) in enumerate(PAGES):
    body, toc = render((SRC / f"{slug}.md").read_text())
    index += sections(body, slug, title)
    side = "".join(f"<h4>{g}</h4>" + "".join(
        f'<a href="{s}.html"{" class=on aria-current=page" if s == slug else ""}>{t}</a>' for s, t in items) for g, items in NAV)
    flat = []
    def walk(ts, lvl):
        for t in ts:
            if t["level"] in (2, 3):
                flat.append(f'<a class="l{t["level"]}" href="#{t["id"]}">{t["name"]}</a>')
            walk(t["children"], lvl + 1)
    walk(toc, 0)
    pn = ""
    if i:
        pn += f'<a class="prev" href="{PAGES[i-1][0]}.html"><small>Previous</small>{PAGES[i-1][1]}</a>'
    if i + 1 < len(PAGES):
        pn += f'<a class="next" href="{PAGES[i+1][0]}.html"><small>Next</small>{PAGES[i+1][1]}</a>'
    lead = re.search(r"</h1>\s*<p>(.*?)</p>", body, re.S)
    desc = html.unescape(re.sub("<[^>]+>", "", lead.group(1))) if lead else title
    (OUT / f"{slug}.html").write_text(
        head(f"{title} · botify-wa", desc, "doc") + header(True) +
        f'<div class="layout"><aside class="side">{side}</aside><main><p class="crumb">{group}</p><article>{body}</article>'
        f'<div class="pager">{pn}</div><p class="edit">botify-wa 1.1.1 · MIT License</p></main>'
        f'<aside class="toc">{"<h4>On this page</h4>" + "".join(flat) if flat else ""}</aside></div>' + TAIL)

# Landing page
code, _ = render('''```js
import { Bot } from "botify-wa";

const bot = new Bot({ prefix: "!" });

bot.command("ping", async (ctx) => {
  await ctx.reply("pong");
});

await bot.start();
```''')
install, _ = render("```bash\nnpx botify-wa build my-bot\ncd my-bot\nnpm install\nnpm start\n```")
cards = [("commands", "Commands", "Aliases, sub-commands, cooldowns, owner and group admin checks."),
         ("plugins", "Plugins", "One file per feature, loaded from a folder."),
         ("sending", "Messages", "Text, media, stickers, albums and link cards."),
         ("interactive", "Interactive", "Buttons, list menus, polls, contacts and locations."),
         ("dashboard", "Terminal and dashboard", "Pair by QR code, read logs and reconnect, locally."),
         ("concepts", "Built-in safeguards", "Per-chat queues, outbound pacing and reconnect backoff.")]
(OUT / "index.html").write_text(
    head("botify-wa · WhatsApp bots in Node.js", "WhatsApp bot framework for Node.js", "home") + header(False) +
    f'''<section class="hero"><div><h1>WhatsApp bots, written as <em>commands</em>.</h1>
<p>botify-wa handles routing, permissions, cooldowns and reconnects, so your code is mostly command handlers.</p>
<p><a class="btn p" href="getting-started.html">Get started</a><a class="btn" href="api-context.html">API reference</a></p></div>
<div>{code}</div></section>
<section class="wrap"><h2>Create a project</h2>{install}
<div class="cards">{"".join(f'<a href="{s}.html"><strong>{t}</strong><span>{d}</span></a>' for s, t, d in cards)}</div>
<div class="note">botify-wa uses an unofficial protocol and is not affiliated with WhatsApp or Meta. Accounts can be restricted or banned.</div></section>
<footer>MIT License. Uses a vendored copy of Baileys.</footer>''' + TAIL)

# Old single-page URL: forward its anchors to the new pages
OLD = {"introduction": "getting-started.html", "requirements": "getting-started.html#requirements",
       "installation": "getting-started.html#option-b-add-to-an-existing-project",
       "quick-start": "getting-started.html#option-a-generate-a-project", "commands": "commands.html",
       "plugins": "plugins.html", "sending-messages": "sending.html", "events-and-errors": "events.html",
       "message-handling": "concepts.html", "context": "api-context.html", "configuration": "configuration.html",
       "command-line": "cli.html", "web-dashboard": "dashboard.html", "dashboard-http-api": "dashboard.html#http-api",
       "exports": "api-utilities.html", "security-notice": "security.html", "faq-and-troubleshooting": "faq.html",
       "changelog": "security.html#changelog", "license": "security.html#license"}
(OUT / "docs.html").write_text(f'''<!doctype html><meta charset="utf-8"><title>botify-wa documentation</title>
<script>location.replace({json.dumps(OLD)}[location.hash.slice(1)]||"getting-started.html")</script>
<noscript><meta http-equiv="refresh" content="0;url=getting-started.html"></noscript><a href="getting-started.html">Documentation</a>''')

(OUT / "search-index.js").write_text("window.SEARCH=" + json.dumps(index, ensure_ascii=False) + ";")

base = (SRC / "base.css").read_text()
light = HtmlFormatter(style="friendly").get_style_defs(".code")
dark = HtmlFormatter(style="github-dark")
def tokens(css, prefix):
    return "\n".join(prefix + l.split("/*")[0] for l in css.split("\n") if l.startswith(".code ."))
d = dark.get_style_defs(".code")
(OUT / "style.css").write_text(base + "\n" + tokens(light, "") +
    "\n" + tokens(d, ':root[data-theme="dark"] ') +
    "\n@media(prefers-color-scheme:dark){\n" + tokens(d, ':root:not([data-theme="light"]) ') + "\n}\n")
(OUT / "app.js").write_text((SRC / "app.js").read_text())
print(len(PAGES), "pages,", len(index), "search sections")
