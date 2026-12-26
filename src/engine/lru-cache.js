/**
 * lru-cache.js
 * ------------
 * High-performance, O(1) LRU (Least Recently Used) cache with:
 *   - TTL expiration support
 *   - In-flight Promise deduplication (coalescing) to prevent dogpiling/thundering herds
 *   - Bounded memory footprint (automatic eviction of least recently used entries)
 *
 * Perfect for caching WhatsApp group metadata, sender profile lookups, and cooldowns.
 */

class LRUNode {
  constructor(key, value, expiry) {
    this.key = key;
    this.value = value;
    this.expiry = expiry;
    this.prev = null;
    this.next = null;
  }
}

export class FastLRUCache {
  /**
   * @param {{ maxSize?: number, defaultTtlMs?: number }} [opts]
   */
  constructor(opts = {}) {
    this.maxSize = opts.maxSize ?? 500;
    this.defaultTtlMs = opts.defaultTtlMs ?? 300_000; // 5 minutes default
    /** @type {Map<string, LRUNode>} */
    this.map = new Map();
    /** @type {Map<string, Promise<any>>} */
    this.inflight = new Map();

    // Sentinel dummy head and tail to avoid null-check branching in hot paths
    this.head = new LRUNode(null, null, 0);
    this.tail = new LRUNode(null, null, 0);
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  get size() {
    return this.map.size;
  }

  /**
   * Detach node from its current position in the linked list.
   * @private
   */
  _detach(node) {
    node.prev.next = node.next;
    node.next.prev = node.prev;
  }

  /**
   * Insert node right after head (most recently used position).
   * @private
   */
  _attachHead(node) {
    node.next = this.head.next;
    node.prev = this.head;
    this.head.next.prev = node;
    this.head.next = node;
  }

  /**
   * Move an existing node to head.
   * @private
   */
  _moveToHead(node) {
    this._detach(node);
    this._attachHead(node);
  }

  /**
   * Evict the least recently used node (node right before tail).
   * @private
   */
  _evictTail() {
    const lru = this.tail.prev;
    if (lru !== this.head) {
      this._detach(lru);
      this.map.delete(lru.key);
    }
  }

  /**
   * Retrieve cached value if exists and not expired.
   * @param {string} key
   * @returns {any | undefined}
   */
  get(key) {
    const node = this.map.get(key);
    if (!node) return undefined;

    const now = Date.now();
    if (node.expiry > 0 && node.expiry <= now) {
      this.delete(key);
      return undefined;
    }

    this._moveToHead(node);
    return node.value;
  }

  /**
   * Set key-value with TTL.
   * @param {string} key
   * @param {any} value
   * @param {number} [ttlMs]
   */
  set(key, value, ttlMs = this.defaultTtlMs) {
    const now = Date.now();
    const expiry = ttlMs > 0 ? now + ttlMs : 0;

    let node = this.map.get(key);
    if (node) {
      node.value = value;
      node.expiry = expiry;
      this._moveToHead(node);
      return;
    }

    if (this.map.size >= this.maxSize) {
      this._evictTail();
    }

    node = new LRUNode(key, value, expiry);
    this.map.set(key, node);
    this._attachHead(node);
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  delete(key) {
    // Also detach any in-flight fetch so a stale resolution cannot repopulate this key
    this.inflight.delete(key);
    const node = this.map.get(key);
    if (!node) return false;
    this._detach(node);
    this.map.delete(key);
    return true;
  }

  /** Alias compatible with Baileys CacheStore interface. */
  del(key) {
    return this.delete(key);
  }

  /** Bulk get compatible with Baileys CacheStore `mget(keys)` interface. */
  mget(keys) {
    const out = {};
    if (!Array.isArray(keys)) return out;
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const v = this.get(k);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  /** Bulk set compatible with Baileys CacheStore `mset(entries)` interface. */
  mset(entries) {
    if (!Array.isArray(entries)) return;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e && e.key !== undefined) {
        this.set(e.key, e.value, e.ttl ? e.ttl * 1000 : this.defaultTtlMs);
      }
    }
  }

  /** Alias compatible with Baileys CacheStore interface. */
  flushAll() {
    this.clear();
  }

  clear() {
    this.map.clear();
    this.inflight.clear();
    this.head.next = this.tail;
    this.tail.prev = this.head;
  }

  /**
   * High-performance coalescing fetch:
   * Returns cached value if valid. If missing, runs `fetchFn()`, deduping concurrent
   * identical calls so that 10 concurrent requests only result in 1 call to `fetchFn`.
   *
   * Safe against invalidation races: if `delete(key)` or `clear()` was called while
   * `fetchFn()` was in flight, the stale result is returned to callers but NOT written
   * back into the cache.
   *
   * @param {string} key
   * @param {() => Promise<any>} fetchFn
   * @param {number} [ttlMs]
   * @returns {Promise<any>}
   */
  async getOrFetch(key, fetchFn, ttlMs = this.defaultTtlMs) {
    const cached = this.get(key);
    if (cached !== undefined) return cached;

    let inflightPromise = this.inflight.get(key);
    if (inflightPromise) {
      return inflightPromise;
    }

    let currentPromise;
    currentPromise = (async () => {
      try {
        const val = await fetchFn();
        // Only write to cache if this exact inflight request wasn't invalidated
        if (val !== undefined && val !== null && this.inflight.get(key) === currentPromise) {
          this.set(key, val, ttlMs);
        }
        return val;
      } finally {
        if (this.inflight.get(key) === currentPromise) {
          this.inflight.delete(key);
        }
      }
    })();

    this.inflight.set(key, currentPromise);
    return currentPromise;
  }
}
