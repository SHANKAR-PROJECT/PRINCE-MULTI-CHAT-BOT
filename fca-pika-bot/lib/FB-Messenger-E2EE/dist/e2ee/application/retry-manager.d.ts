import type { E2EEClient } from "./e2ee-client.js";
import type { OutboundMessageCache } from "./outbound-message-cache.js";
import type { FacebookE2EESocket } from "../transport/noise/noise-socket.js";
import { type Node } from "../transport/binary/wa-binary.js";
import type { RawPreKeyBundle } from "../../models/e2ee.js";
export interface E2EERetryManagerOptions {
    cache: OutboundMessageCache;
    getClient: () => E2EEClient;
    getSocket: () => FacebookE2EESocket | null;
    getSelfJid: () => string;
    getPreKeyBundle: (jid: string) => Promise<RawPreKeyBundle>;
}
/** Handles Messenger E2EE retry receipts using recent outbound encrypted payloads. */
export declare class E2EERetryManager {
    private readonly opts;
    constructor(opts: E2EERetryManagerOptions);
    handleReceipt(node: Node): Promise<void>;
    private resolveRetryRequesterJid;
    private preKeyBundleFromRetryReceipt;
    private findChild;
    private keyWithSignalPrefix;
    private readSignalKeyId;
}
//# sourceMappingURL=retry-manager.d.ts.map