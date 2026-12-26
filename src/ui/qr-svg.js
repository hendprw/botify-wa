/**
 * qr-svg.js
 * ---------
 * Zero-dependency QR Code SVG generator using qrcode-terminal's vendored QRCode engine.
 * Renders crisp, scannable vector QR codes for the Web Dashboard GUI.
 */

import { createRequire } from "module";

const require = createRequire(import.meta.url);
const QRCode = require("qrcode-terminal/vendor/QRCode");
const QRErrorCorrectLevel = require("qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel");

/**
 * Generate a clean SVG string from a WhatsApp QR payload string.
 * @param {string} data
 * @param {{ size?: number, margin?: number, dark?: string, light?: string }} [opts]
 * @returns {string}
 */
export function qrToSvg(data, opts = {}) {
  if (!data) return "";
  const margin = opts.margin ?? 2;
  const dark = opts.dark ?? "#0f172a";
  const light = opts.light ?? "#ffffff";

  const qr = new QRCode(-1, QRErrorCorrectLevel.L);
  qr.addData(data);
  qr.make();

  const count = qr.getModuleCount();
  const total = count + margin * 2;

  let path = "";
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        path += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="${light}" rx="2"/><path d="${path}" fill="${dark}"/></svg>`;
}
