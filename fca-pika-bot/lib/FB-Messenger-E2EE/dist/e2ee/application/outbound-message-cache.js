import { now } from "../../utils/fca-utils.js";
/**
 * Short-lived cache of encrypted outbound message material used to answer
 * Messenger retry receipts without re-registering the device.
 */
export class OutboundMessageCache {
    records = new Map();
    ttlMs;
    maxEntries;
    constructor(opts = {}) {
        this.ttlMs = opts.ttlMs ?? 15 * 60 * 1000;
        this.maxEntries = opts.maxEntries ?? 200;
    }
    remember(record) {
        this.prune();
        this.records.set(record.messageId, record);
        while (this.records.size > this.maxEntries) {
            const oldest = this.records.keys().next().value;
            if (!oldest)
                break;
            this.records.delete(oldest);
        }
    }
    get(messageId) {
        this.prune();
        return this.records.get(messageId);
    }
    prune(nowMs = now()) {
        const cutoff = nowMs - this.ttlMs;
        for (const [messageId, record] of this.records) {
            if (record.createdAtMs < cutoff)
                this.records.delete(messageId);
        }
    }
    clear() {
        this.records.clear();
    }
}
//# sourceMappingURL=outbound-message-cache.js.map