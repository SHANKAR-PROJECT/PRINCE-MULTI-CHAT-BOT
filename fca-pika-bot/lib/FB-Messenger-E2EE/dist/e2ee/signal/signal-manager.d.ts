/**
 * E2EE Signal Manager - Layer 2 (Signal Protocol)
 *
 * Handles all Signal Protocol encrypt/decrypt operations for:
 *   - DM (1-to-1): X3DH session establishment + Double Ratchet
 *   - Group: Sender Key distribution + group cipher
 */
import { ProtocolAddress, SenderKeyDistributionMessage } from "@signalapp/libsignal-client";
import type { DeviceStore } from "../store/device-store.js";
import type { RawPreKeyBundle } from "./prekey-manager.js";
/**
 * Build a ProtocolAddress from a Messenger/WhatsApp JID string.
 * Format: "user.agent:device@server" or "user.agent@server".
 * The agent suffix is part of the Signal user ID; the device suffix is the Signal device ID.
 */
export declare function jidToAddress(jid: string): ProtocolAddress;
export declare function addressToJidKey(addr: ProtocolAddress): string;
/** Establish an outgoing session with a new contact using their prekey bundle (X3DH). */
export declare function establishSession(store: DeviceStore, recipient: ProtocolAddress, rawBundle: RawPreKeyBundle): Promise<void>;
/** Encrypt plaintext for a DM recipient. */
export declare function encryptDM(store: DeviceStore, recipient: ProtocolAddress, selfAddress: ProtocolAddress, plaintext: Uint8Array): Promise<{
    type: "msg" | "pkmsg";
    ciphertext: Uint8Array;
}>;
/** Decrypt a normal Signal message (not first-message). */
export declare function decryptDM(store: DeviceStore, sender: ProtocolAddress, ciphertext: Uint8Array): Promise<Buffer>;
/** Decrypt a PreKeySignalMessage (first message from sender). */
export declare function decryptDMPreKey(store: DeviceStore, sender: ProtocolAddress, selfAddress: ProtocolAddress, ciphertext: Uint8Array): Promise<Buffer>;
/** Create or retrieve a SenderKeyDistributionMessage for the given group/sender. */
export declare function createSenderKeyDistributionMessage(store: DeviceStore, groupJid: string, senderJid: string): Promise<{
    skdm: SenderKeyDistributionMessage;
    distributionId: string;
}>;
/**
 * Process a received SenderKeyDistributionMessage from a group member.
 * Handles both standard Signal and Facebook's signature-less variants.
 */
export declare function processSKDM(store: DeviceStore, senderJid: string, skdmBytes: Uint8Array, groupJid?: string): Promise<void>;
/** Encrypt plaintext for a group using sender key. */
export declare function encryptGroup(store: DeviceStore, groupJid: string, senderJid: string, plaintext: Uint8Array, distributionId?: string): Promise<Uint8Array>;
/** Decrypt a group SenderKeyMessage. */
export declare function decryptGroup(store: DeviceStore, senderJid: string, ciphertext: Uint8Array, groupJid?: string): Promise<Buffer>;
/** Check if a session exists for a given address. */
export declare function hasSession(store: DeviceStore, address: ProtocolAddress): Promise<boolean>;
//# sourceMappingURL=signal-manager.d.ts.map