/**
 * bitmask-flags.js
 * ----------------
 * Vectorized/SIMD-inspired bitmask representation for message attributes.
 *
 * Rather than allocating and checking multiple distinct boolean properties
 * on the heap, flags are packed into a single 32-bit Small Integer (SMI).
 * V8 compiles bitwise operations (&, |, ^) directly to single CPU machine
 * instructions (TEST, AND, OR), allowing multiple property checks in 1 clock cycle.
 */

export const FLAG_IS_GROUP         = 1 << 0;  // 1
export const FLAG_FROM_ME          = 1 << 1;  // 2
export const FLAG_IS_MEDIA         = 1 << 2;  // 4
export const FLAG_IS_OWNER         = 1 << 3;  // 8
export const FLAG_IS_PTT           = 1 << 4;  // 16
export const FLAG_IS_ANIMATED      = 1 << 5;  // 32
export const FLAG_IS_VIEW_ONCE     = 1 << 6;  // 64
export const FLAG_IS_FORWARDED     = 1 << 7;  // 128
export const FLAG_REPLIED_TO_BOT   = 1 << 8;  // 256

/**
 * Packs multiple booleans into a single 32-bit integer bitmask.
 * @inline
 */
export function packMessageFlags({
  isGroup = false,
  fromMe = false,
  isMedia = false,
  isOwner = false,
  isPtt = false,
  isAnimated = false,
  isViewOnce = false,
  isForwarded = false,
  repliedToBot = false,
}) {
  let flags = 0;
  if (isGroup)       flags |= FLAG_IS_GROUP;
  if (fromMe)        flags |= FLAG_FROM_ME;
  if (isMedia)       flags |= FLAG_IS_MEDIA;
  if (isOwner)       flags |= FLAG_IS_OWNER;
  if (isPtt)         flags |= FLAG_IS_PTT;
  if (isAnimated)    flags |= FLAG_IS_ANIMATED;
  if (isViewOnce)    flags |= FLAG_IS_VIEW_ONCE;
  if (isForwarded)   flags |= FLAG_IS_FORWARDED;
  if (repliedToBot)  flags |= FLAG_REPLIED_TO_BOT;
  return flags;
}

/**
 * Fast single-instruction bitwise flag check.
 * @inline
 * @param {number} flags
 * @param {number} mask
 * @returns {boolean}
 */
export function hasFlag(flags, mask) {
  return (flags & mask) !== 0;
}
