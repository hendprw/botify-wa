/**
 * jid-utils
 * ---------
 * Small, dependency-free helpers for classifying WhatsApp JIDs.
 *
 * Optimizations:
 * - Inlined, regex-free normalizeJid using direct index slicing
 * - O(1) char-code chat type discriminator with instant branch resolution
 * - Monomorphic fast paths for isLid and isPn
 */

/** True for WhatsApp's privacy-preserving "@lid" identifier form. */
export function isLid(jid) {
  if (typeof jid !== "string" || jid.length < 5) return false;
  // Fast char code check for "@lid" at end
  const len = jid.length;
  return (
    jid.charCodeAt(len - 4) === 0x40 && // '@'
    jid.charCodeAt(len - 3) === 0x6c && // 'l'
    jid.charCodeAt(len - 2) === 0x69 && // 'i'
    jid.charCodeAt(len - 1) === 0x64    // 'd'
  );
}

/** True for a real phone-number JID ("@s.whatsapp.net"). */
export function isPn(jid) {
  if (typeof jid !== "string" || jid.length < 16) return false;
  return jid.endsWith("@s.whatsapp.net");
}

/**
 * Classifies a chat JID into the four kinds Botify distinguishes:
 * "group" | "channel" | "broadcast" | "private"
 *
 * Uses O(1) character dispatch after the '@' separator.
 * @param {string} jid
 * @returns {"group" | "channel" | "broadcast" | "private"}
 */
export function detectChatType(jid) {
  if (typeof jid !== "string") return "private";

  const atIdx = jid.indexOf("@");
  if (atIdx === -1 || atIdx + 1 >= jid.length) return "private";

  const firstDomainChar = jid.charCodeAt(atIdx + 1);

  // 'g' for @g.us
  if (firstDomainChar === 0x67) {
    if (jid.endsWith("@g.us")) return "group";
  }
  // 'n' for @newsletter
  else if (firstDomainChar === 0x6e) {
    if (jid.endsWith("@newsletter")) return "channel";
  }
  // 'b' for @broadcast
  else if (firstDomainChar === 0x62) {
    if (jid.endsWith("@broadcast")) return "broadcast";
  }

  return "private";
}

/**
 * Strips the device suffix (":12") that WhatsApp appends to a bot's own
 * JID (`sock.user.id`), e.g. "628xxx:12@s.whatsapp.net" → "628xxx@s.whatsapp.net".
 *
 * Optimized: Pure index-based string slicing without RegExp allocations.
 * @param {string | null | undefined} jid
 * @returns {string | null}
 */
export function normalizeJid(jid) {
  if (!jid || typeof jid !== "string") return null;

  const colonIdx = jid.indexOf(":");
  if (colonIdx === -1) return jid;

  const atIdx = jid.indexOf("@", colonIdx);
  if (atIdx === -1) {
    return jid.slice(0, colonIdx);
  }

  return jid.slice(0, colonIdx) + jid.slice(atIdx);
}
