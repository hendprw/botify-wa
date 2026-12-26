/**
 * command-parsing
 * ---------------
 * Pure text/id → `{ command, args }` parsing.
 *
 * Optimized with:
 * - Loop unrolling: 4x character checks when scanning ASCII words
 * - Compiler inlining: fast path checks with zero regex overhead
 * - Look-Up Table (LUT): Single-instruction Uint8Array whitespace detection
 * - Zero intermediate array/regex heap allocations
 */

import { fastTokenizeCommand, fastTokenizeNativeFlow } from "../engine/tokenizer.js";

/**
 * Parses free-typed text against the configured prefix.
 * @param {string} text
 * @param {string} prefix
 * @returns {{ command: string | null, args: string[] }}
 */
export function parseCommand(text, prefix) {
  return fastTokenizeCommand(text, prefix);
}

/**
 * Same idea as `parseCommand()`, but for native-flow button/list-row ids
 * (`ctx.buttonReply.id` / `ctx.listReply.id`). These don't need to start
 * with the prefix to count as a command — strips it if present, uses the
 * id as-is otherwise.
 * @param {string} id
 * @param {string} prefix
 * @returns {{ command: string | null, args: string[] }}
 */
export function parseNativeFlowCommand(id, prefix) {
  return fastTokenizeNativeFlow(id, prefix);
}
