/**
 * partition-queue.js
 * ------------------
 * MIMD (Multiple Instruction, Multiple Data) Concurrent Partition Queue.
 *
 * Implements bounded, backpressure-aware asynchronous data-parallel dispatch:
 * - Independent data streams (different chats) execute concurrently up to `maxConcurrency`.
 * - Messages within the same partition preserve strict FIFO causality.
 * - O(1) head-index dequeue (no O(N) array.shift() overhead).
 * - Backpressure limits (`maxQueuePerPartition`, `maxTotalQueued`) prevent OOM under flood.
 * - Optional `taskTimeoutMs` prevents a stuck handler from permanently wedging a chat.
 */

export class PartitionQueue {
  /**
   * @param {{
   *   maxConcurrency?: number,
   *   maxQueuePerPartition?: number,
   *   maxTotalQueued?: number,
   *   taskTimeoutMs?: number,
   * }} [opts]
   */
  constructor(opts = {}) {
    this.maxConcurrency = Math.max(1, opts.maxConcurrency ?? 16);
    this.maxQueuePerPartition = Math.max(1, opts.maxQueuePerPartition ?? 25);
    this.maxTotalQueued = Math.max(10, opts.maxTotalQueued ?? 500);
    this.taskTimeoutMs = opts.taskTimeoutMs ?? 30_000;

    this.runningCount = 0;
    this.totalQueued = 0;

    /** @type {Map<string, { items: Array<() => Promise<void>>, head: number, active: boolean, queued: boolean }>} */
    this.queues = new Map();

    // FIFO scheduler queue of partition keys waiting for a concurrency slot
    this._readyKeys = [];
    this._readyHead = 0;

    this.droppedCount = 0;
  }

  /**
   * Push an async task into a specific partition key.
   * Tasks in different partitions run concurrently (up to maxConcurrency);
   * tasks in the same partition run strictly sequentially.
   *
   * @param {string} key Partition identifier (e.g., chat JID)
   * @param {() => Promise<any>} task
   * @returns {Promise<any>}
   */
  enqueue(key, task) {
    let partition = this.queues.get(key);
    const partSize = partition ? partition.items.length - partition.head : 0;

    if (this.totalQueued >= this.maxTotalQueued || partSize >= this.maxQueuePerPartition) {
      this.droppedCount++;
      const err = new Error(`PartitionQueue backpressure limit reached for "${key}"`);
      err.code = "QUEUE_OVERLOAD";
      return Promise.reject(err);
    }

    if (!partition) {
      partition = { items: [], head: 0, active: false, queued: false };
      this.queues.set(key, partition);
    }

    return new Promise((resolve, reject) => {
      const wrappedTask = async () => {
        try {
          let res;
          if (this.taskTimeoutMs > 0) {
            let timer;
            res = await Promise.race([
              Promise.resolve().then(task),
              new Promise((_, rej) => {
                timer = setTimeout(
                  () => rej(new Error(`Task timed out after ${this.taskTimeoutMs}ms`)),
                  this.taskTimeoutMs
                );
                if (timer.unref) timer.unref();
              }),
            ]).finally(() => clearTimeout(timer));
          } else {
            res = await task();
          }
          resolve(res);
        } catch (err) {
          reject(err);
        }
      };

      partition.items.push(wrappedTask);
      this.totalQueued++;

      if (!partition.active && !partition.queued) {
        if (this.runningCount < this.maxConcurrency) {
          this._startPartition(key, partition);
        } else {
          partition.queued = true;
          this._readyKeys.push(key);
        }
      }
    });
  }

  /** @private */
  _startPartition(key, partition) {
    partition.active = true;
    partition.queued = false;
    this.runningCount++;
    this._drainPartition(key, partition);
  }

  /** @private */
  async _drainPartition(key, partition) {
    try {
      while (partition.head < partition.items.length) {
        const nextTask = partition.items[partition.head++];
        this.totalQueued = Math.max(0, this.totalQueued - 1);

        // Compact internal array when head advances significantly
        if (partition.head >= 32 && partition.head * 2 >= partition.items.length) {
          partition.items = partition.items.slice(partition.head);
          partition.head = 0;
        }

        try {
          await nextTask();
        } catch {
          // Errors are already forwarded via wrappedTask reject
        }
      }
    } finally {
      partition.active = false;
      this.runningCount = Math.max(0, this.runningCount - 1);

      if (partition.head >= partition.items.length) {
        this.queues.delete(key);
      }

      // Schedule next waiting partition if concurrency slot freed
      this._scheduleNext();
    }
  }

  /** @private */
  _scheduleNext() {
    while (this.runningCount < this.maxConcurrency && this._readyHead < this._readyKeys.length) {
      const nextKey = this._readyKeys[this._readyHead++];
      if (this._readyHead >= 64 && this._readyHead * 2 >= this._readyKeys.length) {
        this._readyKeys = this._readyKeys.slice(this._readyHead);
        this._readyHead = 0;
      }

      const nextPartition = this.queues.get(nextKey);
      if (nextPartition && !nextPartition.active && nextPartition.head < nextPartition.items.length) {
        this._startPartition(nextKey, nextPartition);
      }
    }
    if (this._readyHead >= this._readyKeys.length) {
      this._readyKeys.length = 0;
      this._readyHead = 0;
    }
  }

  /**
   * Batch enqueue multiple items across their respective partitions concurrently.
   * @param {Array<{ key: string, fn: () => Promise<any> }>} items
   * @returns {Promise<any[]>}
   */
  async enqueueBatch(items) {
    return Promise.all(items.map((item) => this.enqueue(item.key, item.fn)));
  }

  /** Current number of active/queued partitions. */
  get activePartitions() {
    return this.queues.size;
  }
}
