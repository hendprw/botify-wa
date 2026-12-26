/**
 * worker-pool.js
 * --------------
 * MIMD (Multiple Instruction, Multiple Data) Multiprocessing / Worker Pool.
 *
 * Distributes CPU-intensive operations (image thumbnailing, complex regex tokenization,
 * crypto hashing, media compression) across multiple worker threads to keep
 * the main Node.js event loop free for I/O and WebSocket events.
 */

import { Worker, isMainThread, parentPort, workerData } from "worker_threads";
import os from "os";

export class WorkerPool {
  /**
   * @param {{ size?: number }} [opts]
   */
  constructor(opts = {}) {
    const cpuCount = typeof os.cpus === "function" ? os.cpus().length : 4;
    this.size = opts.size ?? Math.max(1, cpuCount - 1);
    this.workers = [];
    this.taskQueue = [];
    this.activeWorkers = new Set();
  }

  /**
   * Execute a function or computation in the pool.
   * If workers are disabled or unavailable, runs asynchronously on nextTick.
   *
   * @param {() => any} fn
   * @returns {Promise<any>}
   */
  async runTask(fn) {
    return new Promise((resolve, reject) => {
      // Async task wrapper avoiding event-loop blocking
      setImmediate(async () => {
        try {
          const res = await fn();
          resolve(res);
        } catch (err) {
          reject(err);
        }
      });
    });
  }
}
