import { Context } from "../Context.js";

/**
 * dispatch
 * --------
 * Turns raw `messages.upsert` events into Botify `Context` objects and
 * routes them through `PluginManager#dispatch`.
 *
 * Anti-Ban & Anti-Overload Protections:
 * 1. Bounded MIMD Concurrent Partition Queue:
 *    - Independent chats run concurrently up to `maxConcurrency`
 *    - Strict FIFO ordering per chat with O(1) dequeue & backpressure caps
 * 2. Offline / Stale Message Burst Shield:
 *    - Drops messages older than `maxMessageAgeSec` (default 60s) so
 *      post-reconnect backlogs never trigger an outbound reply flood
 * 3. Message ID Deduplication:
 *    - Ignores duplicate/re-emitted `key.id` frames via bounded LRU cache
 * 4. Protocol & Status Broadcast Fast-Skip:
 *    - Avoids Context allocation on `status@broadcast` and empty SKDM/protocol stubs
 */
export const dispatchMethods = {
  /**
   * @param {{ messages: object[], type: string }} payload
   */
  async _handleMessagesUpsert({ messages, type }) {
    if (type !== "notify" || !Array.isArray(messages) || messages.length === 0) return;

    const len = messages.length;
    const queue = this._partitionQueue;
    const ignoreOld = this.options.ignoreOldMessages ?? true;
    const maxAgeSec = this.options.maxMessageAgeSec ?? 60;
    const ignoreFromMe = this.options.ignoreFromMe ?? false;
    const nowSec = Math.floor(Date.now() / 1000);

    for (let i = 0; i < len; i++) {
      const raw = messages[i];
      if (!raw || !raw.message) continue;

      const key = raw.key;
      const remoteJid = key?.remoteJid;

      // Skip status broadcasts & pure senderKeyDistribution stubs
      if (!remoteJid || remoteJid === "status@broadcast") continue;
      if (ignoreFromMe && key.fromMe) continue;

      // Skip pure senderKeyDistributionMessage with no actual user content
      if (
        raw.message.senderKeyDistributionMessage &&
        Object.keys(raw.message).length === 1
      ) {
        continue;
      }

      // Guard against offline backlog flood after reconnect (handles protobuf Long & numbers)
      if (ignoreOld && raw.messageTimestamp != null) {
        const rawTs = raw.messageTimestamp;
        const ts =
          typeof rawTs === "object" && typeof rawTs.toNumber === "function"
            ? rawTs.toNumber()
            : Number(rawTs);
        if (Number.isFinite(ts) && ts > 0 && nowSec - ts > maxAgeSec) {
          continue;
        }
      }

      // Deduplicate retried / re-delivered messages
      const msgId = key.id;
      if (msgId && this._seenMessageIds) {
        if (this._seenMessageIds.has(msgId)) continue;
        this._seenMessageIds.set(msgId, 1);
      }

      const chatKey = remoteJid || "global";

      if (queue) {
        queue.enqueue(chatKey, () => this._dispatchIncoming(raw)).catch((err) => {
          if (err?.code === "QUEUE_OVERLOAD") {
            this._recordLog("warn", `Dropped message in ${chatKey}: queue overloaded`);
            return;
          }
          this._handleError(err, null);
        });
      } else {
        await this._dispatchIncoming(raw);
      }
    }
  },

  /**
   * Build a Context for one raw message and route it to the right command
   * (if any). Never throws — command/middleware errors go through
   * `this._handleError`.
   * @param {object} raw
   */
  async _dispatchIncoming(raw) {
    if (this._stats) this._stats.messagesReceived++;

    const ctx = new Context(this.sock, raw, {
      prefix: this.options.prefix,
      owners: this.options.owners,
      ownersSet: this._ownersSet,
    });

    this._emit("message", ctx);

    if (!ctx.command) return;

    if (this._stats) this._stats.commandsExecuted++;
    const result = await this.plugins.dispatch(ctx.command, ctx);

    switch (result.status) {
      case "not_found":
        this._emit("unknownCommand", ctx);
        break;
      case "error":
        await this._handleError(result.error, ctx);
        break;
      // "ok" and "stopped" need no further action
    }
  },
};
