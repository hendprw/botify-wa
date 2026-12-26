/**
 * ansi.js
 * -------
 * Zero-dependency TrueColor (24-bit) ANSI styling, Gemini-style gradient text,
 * rounded box drawing, and terminal layout helpers.
 */

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";
const ITALIC = "\x1b[3m";

// Regex to strip ANSI escape sequences when computing visible string width
const ANSI_RE = /\x1b\[[0-9;]*m/g;

export const colors = {
  reset: RESET,
  bold: (s) => `${BOLD}${s}${RESET}`,
  dim: (s) => `${DIM}${s}${RESET}`,
  italic: (s) => `${ITALIC}${s}${RESET}`,
  rgb: (r, g, b, s) => `\x1b[38;2;${r};${g};${b}m${s}${RESET}`,
  bgRgb: (r, g, b, s) => `\x1b[48;2;${r};${g};${b}m${s}${RESET}`,

  // Gemini-inspired palette
  blue: (s) => `\x1b[38;2;66;133;244m${s}${RESET}`,
  purple: (s) => `\x1b[38;2;155;114;203m${s}${RESET}`,
  pink: (s) => `\x1b[38;2;217;101;112m${s}${RESET}`,
  cyan: (s) => `\x1b[38;2;78;205;196m${s}${RESET}`,
  green: (s) => `\x1b[38;2;74;222;128m${s}${RESET}`,
  yellow: (s) => `\x1b[38;2;250;204;21m${s}${RESET}`,
  red: (s) => `\x1b[38;2;248;113;113m${s}${RESET}`,
  slate: (s) => `\x1b[38;2;148;163;184m${s}${RESET}`,
  border: (s) => `\x1b[38;2;71;85;105m${s}${RESET}`,
  white: (s) => `\x1b[38;2;241;245;249m${s}${RESET}`,
};

// Gemini signature 3-stop gradient: Blue (#4285F4) -> Purple (#9B72CB) -> Coral (#D96570)
const GEMINI_STOPS = [
  [66, 133, 244],
  [155, 114, 203],
  [217, 101, 112],
];

/**
 * Interpolate an RGB color along a multi-stop gradient at position t in [0, 1].
 */
function sampleGradient(stops, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (stops.length - 1);
  const idx = Math.min(Math.floor(scaled), stops.length - 2);
  const localT = scaled - idx;
  const c0 = stops[idx];
  const c1 = stops[idx + 1];
  return [
    Math.round(c0[0] + (c1[0] - c0[0]) * localT),
    Math.round(c0[1] + (c1[1] - c0[1]) * localT),
    Math.round(c0[2] + (c1[2] - c0[2]) * localT),
  ];
}

/**
 * Apply horizontal Gemini gradient across a single line of text.
 */
export function gradientLine(text, stops = GEMINI_STOPS) {
  const chars = [...text];
  const len = Math.max(1, chars.length - 1);
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === " ") {
      out += " ";
      continue;
    }
    const [r, g, b] = sampleGradient(stops, i / len);
    out += `\x1b[38;2;${r};${g};${b}m${ch}`;
  }
  return out + RESET;
}

/**
 * Apply smooth diagonal/horizontal Gemini gradient across multi-line ASCII art.
 */
export function gradientBanner(lines, stops = GEMINI_STOPS) {
  const maxLen = Math.max(...lines.map((l) => [...l].length), 1);
  return lines
    .map((line, rowIdx) => {
      const chars = [...line];
      let out = "";
      for (let colIdx = 0; colIdx < chars.length; colIdx++) {
        const ch = chars[colIdx];
        if (ch === " ") {
          out += " ";
          continue;
        }
        // Subtle diagonal flow like Gemini CLI
        const t = (colIdx + rowIdx * 2.2) / (maxLen + lines.length * 2.2);
        const [r, g, b] = sampleGradient(stops, t);
        out += `\x1b[38;2;${r};${g};${b}m${ch}`;
      }
      return out + RESET;
    })
    .join("\n");
}

export function stripAnsi(str) {
  return String(str).replace(ANSI_RE, "");
}

/**
 * Compute approximate terminal column width (handles emojis / wide chars cleanly).
 */
export function visibleLength(str) {
  const clean = stripAnsi(str);
  let len = 0;
  for (const ch of clean) {
    const cp = ch.codePointAt(0);
    // Double-width emojis (SMP range) take 2 columns; BMP symbols like ✦, ●, ✔ take 1
    if (cp > 0x1f000) {
      len += 2;
    } else {
      len += 1;
    }
  }
  return len;
}

/**
 * Render a Gemini-CLI-style rounded box card.
 * @param {string[]} lines
 * @param {{ title?: string, width?: number, padX?: number }} [opts]
 */
export function roundedBox(lines, opts = {}) {
  const padX = opts.padX ?? 2;
  const maxContent = Math.max(
    ...lines.map((l) => visibleLength(l)),
    opts.title ? visibleLength(opts.title) + 2 : 0
  );
  const termWidth = process.stdout.columns || 80;
  const innerWidth = Math.min(
    Math.max(opts.width ?? maxContent + padX * 2, maxContent + padX * 2),
    Math.max(40, termWidth - 4)
  );

  const b = colors.border;
  let topBorder;
  if (opts.title) {
    const titleStr = ` ${opts.title} `;
    const rem = Math.max(0, innerWidth - visibleLength(titleStr) - 1);
    topBorder = b("╭─") + titleStr + b("─".repeat(rem) + "╮");
  } else {
    topBorder = b("╭" + "─".repeat(innerWidth) + "╮");
  }

  const body = lines.map((line) => {
    const vLen = visibleLength(line);
    const rightPad = Math.max(0, innerWidth - padX - vLen);
    return b("│") + " ".repeat(padX) + line + " ".repeat(rightPad) + b("│");
  });

  const bottomBorder = b("╰" + "─".repeat(innerWidth) + "╯");
  return [topBorder, ...body, bottomBorder].join("\n");
}

/**
 * Format uptime seconds into a human-readable string like "1h 12m 05s".
 */
export function formatUptime(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/**
 * Status pill badge for CLI rendering.
 */
export function statusBadge(status) {
  switch (status) {
    case "online":
      return colors.green("● ONLINE");
    case "qr":
      return colors.yellow("◌ WAITING QR");
    case "connecting":
    case "reconnecting":
      return colors.cyan("◐ CONNECTING");
    case "offline":
    case "stopped":
    default:
      return colors.red("○ OFFLINE");
  }
}

export const BOTIFY_LOGO = [
  "██████╗  ██████╗ ████████╗██╗███████╗██╗   ██╗",
  "██╔══██╗██╔═══██╗╚══██╔══╝██║██╔════╝╚██╗ ██╔╝",
  "██████╔╝██║   ██║   ██║   ██║█████╗   ╚████╔╝ ",
  "██╔══██╗██║   ██║   ██║   ██║██╔══╝    ╚██╔╝  ",
  "██████╔╝╚██████╔╝   ██║   ██║██║        ██║   ",
  "╚═════╝  ╚═════╝    ╚═╝   ╚═╝╚═╝        ╚═╝   ",
];
