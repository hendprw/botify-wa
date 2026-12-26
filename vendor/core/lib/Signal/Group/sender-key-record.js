import { BufferJSON } from '../../Utils/generics.js';
import { SenderKeyState } from './sender-key-state.js';
export class SenderKeyRecord {
    constructor(serialized) {
        this.MAX_STATES = 5;
        this.senderKeyStates = [];
        if (serialized) {
            for (const structure of serialized) {
                this.senderKeyStates.push(new SenderKeyState(null, null, null, null, null, null, structure));
            }
        }
    }
    isEmpty() {
        return this.senderKeyStates.length === 0;
    }
    getSenderKeyState(keyId) {
        if (keyId === undefined && this.senderKeyStates.length) {
            return this.senderKeyStates[this.senderKeyStates.length - 1];
        }
        // Search newest-to-oldest so refreshed SKDMs always win over stale duplicates
        for (let i = this.senderKeyStates.length - 1; i >= 0; i--) {
            if (this.senderKeyStates[i].getKeyId() === keyId) {
                return this.senderKeyStates[i];
            }
        }
        return undefined;
    }
    addSenderKeyState(id, iteration, chainKey, signatureKey) {
        // Remove any prior state with the same senderKeyId to prevent stale shadowing & slot waste
        const existingIdx = this.senderKeyStates.findIndex(state => state.getKeyId() === id);
        if (existingIdx !== -1) {
            this.senderKeyStates.splice(existingIdx, 1);
        }
        this.senderKeyStates.push(new SenderKeyState(id, iteration, chainKey, null, signatureKey));
        if (this.senderKeyStates.length > this.MAX_STATES) {
            this.senderKeyStates.shift();
        }
    }
    setSenderKeyState(id, iteration, chainKey, keyPair) {
        this.senderKeyStates.length = 0;
        this.senderKeyStates.push(new SenderKeyState(id, iteration, chainKey, keyPair));
    }
    serialize() {
        return this.senderKeyStates.map(state => state.getStructure());
    }
    static deserialize(data) {
        const str = Buffer.from(data).toString('utf-8');
        const parsed = JSON.parse(str, BufferJSON.reviver);
        return new SenderKeyRecord(parsed);
    }
}
//# sourceMappingURL=sender-key-record.js.map