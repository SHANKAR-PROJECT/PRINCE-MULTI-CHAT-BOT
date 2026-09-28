export interface RecentE2EEOutgoing {
    kind: "dm" | "group";
    chatJid: string;
    messageId: string;
    messageType: string;
    messageApp: Buffer;
    frankingTag: Buffer;
    createdAtMs: number;
}
export interface OutboundMessageCacheOptions {
    ttlMs?: number;
    maxEntries?: number;
}
/**
 * Short-lived cache of encrypted outbound message material used to answer
 * Messenger retry receipts without re-registering the device.
 */
export declare class OutboundMessageCache {
    private readonly records;
    private readonly ttlMs;
    private readonly maxEntries;
    constructor(opts?: OutboundMessageCacheOptions);
    remember(record: RecentE2EEOutgoing): void;
    get(messageId: string): RecentE2EEOutgoing | undefined;
    prune(nowMs?: number): void;
    clear(): void;
}
//# sourceMappingURL=outbound-message-cache.d.ts.map