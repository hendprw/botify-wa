/**
 * group-info
 * ----------
 * High-performance group-metadata lookups and classification.
 *
 * Optimizations Applied:
 * 1. Shared LRU Cache + In-Flight Coalescing:
 *    - Uses sock._groupCache (FastLRUCache) when available to prevent repeated
 *      WebSocket requests for the same group across messages.
 *    - Eliminates thundering herds: multiple concurrent messages in the same
 *      group share the single in-flight network Promise.
 * 2. Algorithmic Inlining:
 *    - Replaced [sender, lid, pn].filter().includes() with direct unrolled
 *      equality checks, avoiding 1000+ inner array searches on large groups.
 * 3. Single-pass admin extraction:
 *    - Replaced .filter().map() with pre-allocated single-pass collection.
 */

import { FastLRUCache } from "../engine/lru-cache.js";

// Global fallback cache if socket does not attach one
const fallbackGroupCache = new FastLRUCache({ maxSize: 500, defaultTtlMs: 300_000 });

export const groupInfoMethods = {
  /**
   * Fetches (and caches) this chat's group metadata. Returns `null` outside
   * of groups, or if the fetch fails (e.g. bot was removed from the group).
   */
  async _getGroupMetadata() {
    if (this.chatType !== "group") return null;
    if (this._groupMetadataCache !== undefined) return this._groupMetadataCache;

    const cache = this.sock?._groupCache ?? fallbackGroupCache;

    try {
      this._groupMetadataCache = await cache.getOrFetch(this.from, async () => {
        return await this.sock.groupMetadata(this.from);
      });
    } catch {
      this._groupMetadataCache = null;
    }

    return this._groupMetadataCache;
  },

  /**
   * Whether the sender is an admin (or superadmin) of the current group.
   * Always `false` outside of groups.
   */
  async isGroupAdmin() {
    const metadata = await this._getGroupMetadata();
    if (!metadata || !metadata.participants) return false;

    const s1 = this.sender;
    const s2 = this.senderLid;
    const s3 = this.senderPn;

    const participants = metadata.participants;
    const len = participants.length;

    // Unrolled scan through participants without allocating intermediate arrays
    for (let i = 0; i < len; i++) {
      const p = participants[i];
      const pid = p.id;
      if (pid === s1 || (s2 && pid === s2) || (s3 && pid === s3)) {
        return p.admin === "admin" || p.admin === "superadmin";
      }
    }

    return false;
  },

  /**
   * Whether the *bot itself* is an admin (or superadmin) of the current
   * group. Always `false` outside of groups.
   */
  async isBotAdmin() {
    const metadata = await this._getGroupMetadata();
    if (!metadata || (!this.botJid && !this.botLid) || !metadata.participants) return false;

    const botJid = this.botJid;
    const botLid = this.botLid;
    const participants = metadata.participants;
    const len = participants.length;

    for (let i = 0; i < len; i++) {
      const p = participants[i];
      if ((botJid && p.id === botJid) || (botLid && p.id === botLid)) {
        return p.admin === "admin" || p.admin === "superadmin";
      }
    }

    return false;
  },

  /**
   * All admin (and superadmin) JIDs in the current group, as a plain array.
   * Single-pass linear scan.
   * @returns {Promise<string[]>}
   */
  async groupAdmins() {
    const metadata = await this._getGroupMetadata();
    if (!metadata || !metadata.participants) return [];

    const participants = metadata.participants;
    const len = participants.length;
    const admins = [];

    for (let i = 0; i < len; i++) {
      const p = participants[i];
      if (p.admin === "admin" || p.admin === "superadmin") {
        admins.push(p.id);
      }
    }

    return admins;
  },

  /**
   * The current group's display name (its "subject"). Returns `null`
   * outside of groups or if metadata couldn't be fetched.
   */
  async getGroupName() {
    const metadata = await this._getGroupMetadata();
    return metadata?.subject ?? null;
  },

  /**
   * A human-readable one-liner describing where this message came from.
   */
  async describeChat() {
    if (this.chatType === "group") {
      const name = await this.getGroupName();
      return `group "${name ?? this.from}"`;
    }
    if (this.chatType === "channel") return "channel";
    if (this.chatType === "broadcast") return "broadcast list";
    return "private chat";
  },
};
