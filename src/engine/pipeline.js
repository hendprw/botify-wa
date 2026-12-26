/**
 * pipeline.js
 * -----------
 * MISD (Multiple Instruction, Single Data) Message Processing Pipeline.
 *
 * Key Optimizations:
 * 1. True Zero-Promise Sync Fast-Path: Synchronous chains return boolean `true`/`false`
 *    directly without allocating any Promises or scheduling microtasks.
 * 2. Seamless Async Continuation: Transitions to an async continuation only when a
 *    middleware actually returns a Promise/thenable.
 * 3. Immediate Short-Circuiting on `false`.
 */

/**
 * Executes a middleware chain using a true Sync/Async hybrid fast-path.
 *
 * @param {Array<Function>} middlewares
 * @param {import('../Context.js').Context} ctx
 * @returns {boolean | Promise<boolean>} True if pipeline completed; false if stopped.
 */
export function executeMiddlewarePipeline(middlewares, ctx) {
  const len = middlewares.length;
  for (let idx = 0; idx < len; idx++) {
    const res = middlewares[idx](ctx);
    if (res === false) return false;
    if (res !== undefined && res !== null && typeof res.then === "function") {
      return continueAsyncPipeline(res, middlewares, idx + 1, ctx);
    }
  }
  return true;
}

/** @private */
async function continueAsyncPipeline(firstPromise, middlewares, startIdx, ctx) {
  const firstResult = await firstPromise;
  if (firstResult === false) return false;

  const len = middlewares.length;
  for (let idx = startIdx; idx < len; idx++) {
    const res = middlewares[idx](ctx);
    if (res === false) return false;
    if (res !== undefined && res !== null && typeof res.then === "function") {
      const awaited = await res;
      if (awaited === false) return false;
    }
  }
  return true;
}
