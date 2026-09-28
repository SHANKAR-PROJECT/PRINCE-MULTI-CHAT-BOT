/**
 * E2EE Client - Layer orchestrator
 *
 * Ties together all E2EE layers:
 *   - DeviceStore (key persistence)
 *   - Signal Manager (DM + Group encryption)
 *   - Message Builder (protobuf)
 *   - Media Crypto (AES-CBC + HMAC + HKDF)
 *   - Media Upload (HTTP)
 *   - Noise Handshake (transport) - used by connection layer
 *
 * This replaces the stub E2EEService for actual E2EE message handling.
 */
import type { DeviceStore } from "../store/device-store.js";
import type { MediaTypeKey } from "../media/media-crypto.js";
import type { E2EEDecryptMediaOptions, E2EEEncryptMediaResult, E2EESendTextOptions, EncryptionResult } from "../../models/e2ee.js";
export type { E2EEDecryptMediaOptions, E2EEEncryptMediaOptions, E2EEEncryptMediaResult, E2EESendTextOptions, E2EESendTextResult, EncryptionResult, MediaFields, } from "../../models/e2ee.js";
import { encodeMessageApplication, encodeMessageTransport, encodeTextMessage, encodeImageMessage, encodeVideoMessage, encodeAudioMessage, encodeDocumentMessage, encodeStickerMessage, encodeReactionMessage, encodeEditMessage, encodeRevokeMessage } from "../message/message-builder.js";
import type { RawPreKeyBundle } from "../../models/e2ee.js";
import type { MediaUploadConfig } from "../../models/media.js";
export interface DMTextFanoutPayloads {
    type: "dm";
    messageApp: Buffer;
    devicePayload: Buffer;
    selfDevicePayload: Buffer;
    frankingTag: Buffer;
}
export declare class E2EEClient {
    private store;
    constructor(store: DeviceStore);
    /** Establish a session with a contact using their prekey bundle (X3DH). */
    establishSession(recipientJid: string, bundle: RawPreKeyBundle): Promise<void>;
    processSenderKeyDistribution(senderJid: string, skdmBytes: Buffer, groupJid?: string): Promise<void>;
    /** Build DM text transports for V3 participant fanout. */
    buildDMTextFanoutPayloads(opts: E2EESendTextOptions): Promise<DMTextFanoutPayloads>;
    /**
     * Build and encrypt a DM text message for Signal transport.
     * Kept for low-level callers; production send should fan out through participants.
     */
    encryptDMText(opts: E2EESendTextOptions): Promise<Extract<EncryptionResult, {
        type: "dm";
    }>>;
    /** Build and encrypt a group text message. */
    encryptGroupText(groupJid: string, selfJid: string, text: string, messageId: string, replyToId?: string, replyToSenderJid?: string): Promise<Extract<EncryptionResult, {
        type: "group";
    }>>;
    /** Build and encrypt a pre-built MessageApplication for a group send. */
    encryptGroupMessageApplication(groupJid: string, selfJid: string, messageApp: Buffer, messageId: string): Promise<Omit<Extract<EncryptionResult, {
        type: "group";
    }>, "frankingTag">>;
    /** Create a sender-key distribution payload for targeted group retry responses. */
    createSenderKeyDistributionPayload(groupJid: string, selfJid: string): Promise<{
        groupId: string;
        skdmBytes: Buffer;
        distributionId: string;
    }>;
    /** Encrypt a MessageApplication payload directly to one device (used for retry responses). */
    encryptMessageAppForDevice(recipientJid: string, selfJid: string, messageApp: Buffer, opts?: {
        skdm?: {
            groupId: string;
            skdmBytes: Buffer;
        };
        dsm?: {
            destinationJid: string;
            phash: string;
        };
        backupDirective?: {
            messageId: string;
            actionType: "UPSERT" | "REMOVE";
        };
    }): Promise<{
        type: "msg" | "pkmsg";
        ciphertext: Buffer;
    }>;
    /** Check if a session exists for a given device JID. */
    hasSession(jid: string): Promise<boolean>;
    /** Encrypt an SKDM for a specific device DM. */
    encryptSKDM(recipientJid: string, selfJid: string, skdm: {
        groupId: string;
        skdmBytes: Buffer;
    }): Promise<{
        type: "msg" | "pkmsg";
        ciphertext: Buffer;
    }>;
    encryptDevicePayload(recipientJid: string, selfJid: string, payload: Buffer): Promise<{
        type: "msg" | "pkmsg";
        ciphertext: Buffer;
    }>;
    /** Decrypt a DM Signal message (type = "msg"). Returns raw MessageTransport bytes. */
    decryptDMMessage(senderJid: string, ciphertext: Buffer): Promise<Buffer>;
    /** Decrypt a DM PreKeySignalMessage (first message from sender). */
    decryptDMPreKeyMessage(senderJid: string, selfJid: string, ciphertext: Buffer): Promise<Buffer>;
    decryptGroupMessage(senderJid: string, ciphertext: Buffer, groupJid?: string): Promise<Buffer>;
    /** Encrypt media bytes for upload. Returns crypto fields + uploadable buffer. */
    encryptMedia(data: Buffer, type: MediaTypeKey): import("../media/media-crypto.js").EncryptMediaResult;
    /** Decrypt downloaded E2EE media. */
    decryptMedia(opts: E2EEDecryptMediaOptions): Buffer;
    /**
     * Encrypt + upload media in one step.
     * Returns all fields needed to build a ConsumerApplication media message.
     * @param refreshConfig Optional callback to refresh upload config on 401.
     */
    encryptAndUploadMedia(uploadConfig: MediaUploadConfig, data: Buffer, type: MediaTypeKey, mimeType: string, refreshConfig?: () => Promise<MediaUploadConfig>): Promise<E2EEEncryptMediaResult>;
    buildTextMessage: typeof encodeTextMessage;
    buildImageMessage: typeof encodeImageMessage;
    buildVideoMessage: typeof encodeVideoMessage;
    buildAudioMessage: typeof encodeAudioMessage;
    buildDocumentMessage: typeof encodeDocumentMessage;
    buildStickerMessage: typeof encodeStickerMessage;
    buildReactionMessage: typeof encodeReactionMessage;
    buildEditMessage: typeof encodeEditMessage;
    buildRevokeMessage: typeof encodeRevokeMessage;
    buildMessageApplication: typeof encodeMessageApplication;
    buildMessageTransport: typeof encodeMessageTransport;
}
//# sourceMappingURL=e2ee-client.d.ts.map