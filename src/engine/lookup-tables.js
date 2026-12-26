/**
 * lookup-tables.js
 * ----------------
 * Vectorized/SIMD-style Look-Up Tables (LUT) using contiguous Uint8Array.
 * Replaces expensive RegExp state machines and branching conditionals
 * with single-instruction direct array index loads.
 */

// ASCII character classification LUT (256 entries for all single-byte codes)
export const ASCII_WHITESPACE_LUT = new Uint8Array(256);
export const ASCII_DIGIT_LUT = new Uint8Array(256);

// Mark whitespace characters: Space (0x20), Tab (0x09), LF (0x0A), CR (0x0D), VT (0x0B), FF (0x0C), NBSP (0xA0)
ASCII_WHITESPACE_LUT[0x20] = 1;
ASCII_WHITESPACE_LUT[0x09] = 1;
ASCII_WHITESPACE_LUT[0x0a] = 1;
ASCII_WHITESPACE_LUT[0x0d] = 1;
ASCII_WHITESPACE_LUT[0x0b] = 1;
ASCII_WHITESPACE_LUT[0x0c] = 1;
ASCII_WHITESPACE_LUT[0xa0] = 1;

// Mark ASCII digits: '0' (0x30) to '9' (0x39)
for (let i = 0x30; i <= 0x39; i++) {
  ASCII_DIGIT_LUT[i] = 1;
}

/**
 * Monomorphic fast inlined check for ASCII whitespace.
 * @inline
 * @param {number} code
 * @returns {boolean}
 */
export function isWhitespaceCode(code) {
  return code < 256 && ASCII_WHITESPACE_LUT[code] === 1;
}

/**
 * Monomorphic fast inlined check for ASCII digits.
 * @inline
 * @param {number} code
 * @returns {boolean}
 */
export function isDigitCode(code) {
  return code < 256 && ASCII_DIGIT_LUT[code] === 1;
}
