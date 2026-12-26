/**
 * tokenizer.js
 * ------------
 * High-performance, zero-regex, loop-unrolled command and argument tokenizer.
 *
 * Optimizations:
 * 1. Compiler Inlining: Functions kept small and monomorphic for V8 TurboFan.
 * 2. Loop Unrolling: Unrolls 4 characters per iteration when scanning ASCII text,
 *    reducing branch penalty and loop counter overhead.
 * 3. SIMD / LUT Concept: Uses contiguous Uint8Array lookup table for whitespace.
 * 4. Zero Regex & Garbage Reduction: Replaces `.split(/\s+/)` to eliminate
 *    intermediate RegExp compilation, RegExp context switches, and excessive heap strings.
 */

import { ASCII_WHITESPACE_LUT } from "./lookup-tables.js";

// Reusable empty array to avoid allocating `[]` on every failed parse
const EMPTY_ARGS = Object.freeze([]);

/**
 * Fast prefix matcher with loop unrolling for small prefixes.
 * @inline
 * @param {string} text
 * @param {string} prefix
 * @returns {boolean}
 */
export function fastStartsWith(text, prefix) {
  const pLen = prefix.length;
  if (text.length < pLen) return false;

  // Fast path for 1-character prefix (covers 95%+ of bots: '!', '.', '/', '#')
  if (pLen === 1) {
    return text.charCodeAt(0) === prefix.charCodeAt(0);
  }

  // Unrolled comparison for 2 to 4 char prefixes
  if (pLen === 2) {
    return (
      text.charCodeAt(0) === prefix.charCodeAt(0) &&
      text.charCodeAt(1) === prefix.charCodeAt(1)
    );
  }
  if (pLen === 3) {
    return (
      text.charCodeAt(0) === prefix.charCodeAt(0) &&
      text.charCodeAt(1) === prefix.charCodeAt(1) &&
      text.charCodeAt(2) === prefix.charCodeAt(2)
    );
  }
  if (pLen === 4) {
    return (
      text.charCodeAt(0) === prefix.charCodeAt(0) &&
      text.charCodeAt(1) === prefix.charCodeAt(1) &&
      text.charCodeAt(2) === prefix.charCodeAt(2) &&
      text.charCodeAt(3) === prefix.charCodeAt(3)
    );
  }

  // Fallback for longer prefixes
  return text.startsWith(prefix);
}

/**
 * High-performance command tokenizer.
 * Slices only necessary substrings without creating regex instances.
 *
 * @param {string} text
 * @param {string} prefix
 * @returns {{ command: string | null, args: string[] }}
 */
export function fastTokenizeCommand(text, prefix) {
  if (!text || typeof text !== "string") {
    return { command: null, args: EMPTY_ARGS };
  }

  const pLen = prefix.length;
  if (!fastStartsWith(text, prefix)) {
    return { command: null, args: EMPTY_ARGS };
  }

  const len = text.length;
  let idx = pLen;

  // Skip leading whitespace after prefix (e.g., "!  ping")
  while (idx < len) {
    const code = text.charCodeAt(idx);
    if (code >= 256 || ASCII_WHITESPACE_LUT[code] === 0) break;
    idx++;
  }

  if (idx >= len) {
    return { command: null, args: EMPTY_ARGS };
  }

  const cmdStart = idx;

  // Loop unrolling (4x): Find the boundary of the command name
  while (idx + 3 < len) {
    const c0 = text.charCodeAt(idx);
    if (c0 < 256 && ASCII_WHITESPACE_LUT[c0] === 1) break;

    const c1 = text.charCodeAt(idx + 1);
    if (c1 < 256 && ASCII_WHITESPACE_LUT[c1] === 1) {
      idx += 1;
      break;
    }

    const c2 = text.charCodeAt(idx + 2);
    if (c2 < 256 && ASCII_WHITESPACE_LUT[c2] === 1) {
      idx += 2;
      break;
    }

    const c3 = text.charCodeAt(idx + 3);
    if (c3 < 256 && ASCII_WHITESPACE_LUT[c3] === 1) {
      idx += 3;
      break;
    }

    idx += 4;
  }

  // Process any remainder for the command boundary
  while (idx < len) {
    const code = text.charCodeAt(idx);
    if (code < 256 && ASCII_WHITESPACE_LUT[code] === 1) break;
    idx++;
  }

  const cmdEnd = idx;
  const command = text.slice(cmdStart, cmdEnd).toLowerCase();

  if (idx >= len) {
    return { command, args: EMPTY_ARGS };
  }

  // Parse remaining arguments without regex
  const args = [];
  while (idx < len) {
    // Skip whitespace delimiters
    while (idx < len) {
      const code = text.charCodeAt(idx);
      if (code >= 256 || ASCII_WHITESPACE_LUT[code] === 0) break;
      idx++;
    }
    if (idx >= len) break;

    const argStart = idx;
    // Find next whitespace delimiter (unrolled 4x)
    while (idx + 3 < len) {
      const c0 = text.charCodeAt(idx);
      if (c0 < 256 && ASCII_WHITESPACE_LUT[c0] === 1) break;
      const c1 = text.charCodeAt(idx + 1);
      if (c1 < 256 && ASCII_WHITESPACE_LUT[c1] === 1) { idx += 1; break; }
      const c2 = text.charCodeAt(idx + 2);
      if (c2 < 256 && ASCII_WHITESPACE_LUT[c2] === 1) { idx += 2; break; }
      const c3 = text.charCodeAt(idx + 3);
      if (c3 < 256 && ASCII_WHITESPACE_LUT[c3] === 1) { idx += 3; break; }
      idx += 4;
    }

    while (idx < len) {
      const code = text.charCodeAt(idx);
      if (code < 256 && ASCII_WHITESPACE_LUT[code] === 1) break;
      idx++;
    }

    args.push(text.slice(argStart, idx));
  }

  return { command, args };
}

/**
 * Fast tokenizer for native-flow button and list reply IDs.
 * Strips prefix if present, otherwise parses id as-is.
 *
 * @param {string} id
 * @param {string} prefix
 * @returns {{ command: string | null, args: string[] }}
 */
export function fastTokenizeNativeFlow(id, prefix) {
  if (!id || typeof id !== "string") {
    return { command: null, args: EMPTY_ARGS };
  }

  const text = fastStartsWith(id, prefix) ? id.slice(prefix.length) : id;
  const len = text.length;
  let idx = 0;

  // Skip leading whitespace
  while (idx < len) {
    const code = text.charCodeAt(idx);
    if (code >= 256 || ASCII_WHITESPACE_LUT[code] === 0) break;
    idx++;
  }

  if (idx >= len) {
    return { command: null, args: EMPTY_ARGS };
  }

  const cmdStart = idx;
  while (idx < len) {
    const code = text.charCodeAt(idx);
    if (code < 256 && ASCII_WHITESPACE_LUT[code] === 1) break;
    idx++;
  }

  const command = text.slice(cmdStart, idx).toLowerCase();
  const args = [];

  while (idx < len) {
    while (idx < len) {
      const code = text.charCodeAt(idx);
      if (code >= 256 || ASCII_WHITESPACE_LUT[code] === 0) break;
      idx++;
    }
    if (idx >= len) break;

    const argStart = idx;
    while (idx < len) {
      const code = text.charCodeAt(idx);
      if (code < 256 && ASCII_WHITESPACE_LUT[code] === 1) break;
      idx++;
    }
    args.push(text.slice(argStart, idx));
  }

  return { command: command || null, args };
}
