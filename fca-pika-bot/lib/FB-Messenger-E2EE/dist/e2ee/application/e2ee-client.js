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
import { encryptMedia, decryptMedia } from "../media/media-crypto.js";
import { encryptDM, decryptDM, decryptDMPreKey, encryptGroup, decryptGroup, createSenderKeyDistributionMessage, processSKDM, establishSession, jidToAddress, hasSession, } from "../signal/signal-manager.js";
import { encodeMessageApplication, encodeMessageTransport, MessageBuilder, encodeTextMessage, encodeImageMessage, encodeVideoMessage, encodeAudioMessage, encodeDocumentMessage, encodeStickerMessage, encodeReactionMessage, encodeEditMessage, encodeRevokeMessage, } from "../message/message-builder.js";
import { uploadMedia } from "../media/media-upload.js";
import { MmsType } from "../media/media-crypto.js";
// E2EEClient
export class E2EEClient {
    store;
    constructor(store) {
        this.store = store;
    }
    // Session management
    /** Establish a session with a contact using their prekey bundle (X3DH). */
    async establishSession(recipientJid, bundle) {
        const addr = jidToAddress(recipientJid);
        await establishSession(this.store, addr, bundle);
    }
    async processSenderKeyDistribution(senderJid, skdmBytes, groupJid) {
        await processSKDM(this.store, senderJid, skdmBytes, groupJid);
    }
    // Message encrypt (DM)
    /** Build DM text transports for V3 participant fanout. */
    async buildDMTextFanoutPayloads(opts) {
        const builder = new MessageBuilder().setText(opts.text);
        if (opts.replyToId && opts.replyToSenderJid) {
            builder.setReply(opts.replyToId, opts.replyToSenderJid);
        }
        const consumerApp = builder.build();
        const { messageApp, frankingTag } = encodeMessageApplication(consumerApp, builder.getReply());
        return {
            type: "dm",
            messageApp,
            devicePayload: encodeMessageTransport({ messageApp }),
            selfDevicePayload: encodeMessageTransport({
                messageApp,
                dsm: { destinationJid: opts.toJid, phash: "" },
            }),
            frankingTag,
        };
    }
    /**
     * Build and encrypt a DM text message for Signal transport.
     * Kept for low-level callers; production send should fan out through participants.
     */
    async encryptDMText(opts) {
        const fanout = await this.buildDMTextFanoutPayloads(opts);
        const recipientAddr = jidToAddress(opts.toJid);
        const selfAddr = jidToAddress(opts.selfJid);
        const encrypted = await encryptDM(this.store, recipientAddr, selfAddr, fanout.devicePayload);
        return {
            type: "dm",
            encrypted: { type: encrypted.type, ciphertext: Buffer.from(encrypted.ciphertext) },
            frankingTag: fanout.frankingTag,
            messageApp: fanout.messageApp,
        };
    }
    /** Build and encrypt a group text message. */
    async encryptGroupText(groupJid, selfJid, text, messageId, replyToId, replyToSenderJid) {
        const builder = new MessageBuilder().setText(text);
        if (replyToId && replyToSenderJid) {
            builder.setReply(replyToId, replyToSenderJid);
        }
        const consumerApp = builder.build();
        const { messageApp, frankingTag } = encodeMessageApplication(consumerApp, builder.getReply());
        const { skdm, distributionId } = await createSenderKeyDistributionMessage(this.store, groupJid, selfJid);
        const groupTransport = encodeMessageTransport({
            messageApp,
            backupDirective: { messageId, actionType: "UPSERT" },
        });
        // Per-device SKDM transport should not include application payload
        const deviceTransport = encodeMessageTransport({
            skdm: { groupId: groupJid, skdmBytes: Buffer.from(skdm.serialize()) },
        });
        // DSM is included only for sender's other devices (same user, different device)
        const selfDeviceTransport = encodeMessageTransport({
            skdm: { groupId: groupJid, skdmBytes: Buffer.from(skdm.serialize()) },
            dsm: { destinationJid: groupJid, phash: "" },
        });
        const groupCiphertext = await encryptGroup(this.store, groupJid, selfJid, groupTransport, distributionId);
        return {
            type: "group",
            messageApp,
            groupCiphertext: Buffer.from(groupCiphertext),
            devicePayload: Buffer.from(deviceTransport),
            selfDevicePayload: Buffer.from(selfDeviceTransport),
            skdmPayload: Buffer.from(groupTransport),
            skdm: {
                groupId: groupJid,
                skdmBytes: Buffer.from(skdm.serialize()),
                distributionId,
            },
            frankingTag,
        };
    }
    /** Build and encrypt a pre-built MessageApplication for a group send. */
    async encryptGroupMessageApplication(groupJid, selfJid, messageApp, messageId) {
        const { skdm, distributionId } = await createSenderKeyDistributionMessage(this.store, groupJid, selfJid);
        const groupTransport = encodeMessageTransport({
            messageApp,
            backupDirective: { messageId, actionType: "UPSERT" },
        });
        const deviceTransport = encodeMessageTransport({
            skdm: { groupId: groupJid, skdmBytes: Buffer.from(skdm.serialize()) },
        });
        const selfDeviceTransport = encodeMessageTransport({
            skdm: { groupId: groupJid, skdmBytes: Buffer.from(skdm.serialize()) },
            dsm: { destinationJid: groupJid, phash: "" },
        });
        const groupCiphertext = await encryptGroup(this.store, groupJid, selfJid, groupTransport, distributionId);
        return {
            type: "group",
            messageApp,
            groupCiphertext: Buffer.from(groupCiphertext),
            devicePayload: Buffer.from(deviceTransport),
            selfDevicePayload: Buffer.from(selfDeviceTransport),
            skdmPayload: Buffer.from(groupTransport),
            skdm: {
                groupId: groupJid,
                skdmBytes: Buffer.from(skdm.serialize()),
                distributionId,
            },
        };
    }
    /** Create a sender-key distribution payload for targeted group retry responses. */
    async createSenderKeyDistributionPayload(groupJid, selfJid) {
        const { skdm, distributionId } = await createSenderKeyDistributionMessage(this.store, groupJid, selfJid);
        return { groupId: groupJid, skdmBytes: Buffer.from(skdm.serialize()), distributionId };
    }
    /** Encrypt a MessageApplication payload directly to one device (used for retry responses). */
    async encryptMessageAppForDevice(recipientJid, selfJid, messageApp, opts = {}) {
        const transport = encodeMessageTransport({
            messageApp,
            skdm: opts.skdm,
            dsm: opts.dsm,
            backupDirective: opts.backupDirective,
        });
        return this.encryptDevicePayload(recipientJid, selfJid, transport);
    }
    /** Check if a session exists for a given device JID. */
    async hasSession(jid) {
        const addr = jidToAddress(jid);
        return hasSession(this.store, addr);
    }
    /** Encrypt an SKDM for a specific device DM. */
    async encryptSKDM(recipientJid, selfJid, skdm) {
        const transport = encodeMessageTransport({
            skdm, // No application payload for SKDM-only DM
        });
        const recipientAddr = jidToAddress(recipientJid);
        const selfAddr = jidToAddress(selfJid);
        const encrypted = await encryptDM(this.store, recipientAddr, selfAddr, transport);
        return {
            type: encrypted.type,
            ciphertext: Buffer.from(encrypted.ciphertext),
        };
    }
    async encryptDevicePayload(recipientJid, selfJid, payload) {
        const recipientAddr = jidToAddress(recipientJid);
        const selfAddr = jidToAddress(selfJid);
        const encrypted = await encryptDM(this.store, recipientAddr, selfAddr, payload);
        return {
            type: encrypted.type,
            ciphertext: Buffer.from(encrypted.ciphertext),
        };
    }
    // Message decrypt
    /** Decrypt a DM Signal message (type = "msg"). Returns raw MessageTransport bytes. */
    async decryptDMMessage(senderJid, ciphertext) {
        const addr = jidToAddress(senderJid);
        return decryptDM(this.store, addr, ciphertext);
    }
    /** Decrypt a DM PreKeySignalMessage (first message from sender). */
    async decryptDMPreKeyMessage(senderJid, selfJid, ciphertext) {
        const senderAddr = jidToAddress(senderJid);
        const selfAddr = jidToAddress(selfJid);
        return decryptDMPreKey(this.store, senderAddr, selfAddr, ciphertext);
    }
    async decryptGroupMessage(senderJid, ciphertext, groupJid) {
        return decryptGroup(this.store, senderJid, ciphertext, groupJid);
    }
    // Media
    /** Encrypt media bytes for upload. Returns crypto fields + uploadable buffer. */
    encryptMedia(data, type) {
        return encryptMedia(data, type);
    }
    /** Decrypt downloaded E2EE media. */
    decryptMedia(opts) {
        return decryptMedia(opts);
    }
    /**
     * Encrypt + upload media in one step.
     * Returns all fields needed to build a ConsumerApplication media message.
     * @param refreshConfig Optional callback to refresh upload config on 401.
     */
    async encryptAndUploadMedia(uploadConfig, data, type, mimeType, refreshConfig) {
        const mmsTypeStr = MmsType[type];
        const encrypted = encryptMedia(data, type);
        const uploaded = await uploadMedia(uploadConfig, encrypted.dataToUpload, encrypted.fileEncSHA256, mmsTypeStr, {
            refreshConfig,
        });
        const mediaKeyTimestamp = Math.floor(Date.now() / 1000);
        return {
            mediaKey: encrypted.mediaKey,
            fileSHA256: encrypted.fileSHA256,
            fileEncSHA256: encrypted.fileEncSHA256,
            fileLength: encrypted.fileLength,
            directPath: uploaded.directPath,
            handle: uploaded.handle,
            objectId: uploaded.objectId,
            mediaFields: {
                mimeType,
                fileSHA256: encrypted.fileSHA256,
                fileLength: encrypted.fileLength,
                mediaKey: encrypted.mediaKey,
                fileEncSHA256: encrypted.fileEncSHA256,
                directPath: uploaded.directPath,
                objectId: uploaded.objectId,
                mediaKeyTimestamp,
            },
        };
    }
    // Message builder helpers (passthrough)
    buildTextMessage = encodeTextMessage;
    buildImageMessage = encodeImageMessage;
    buildVideoMessage = encodeVideoMessage;
    buildAudioMessage = encodeAudioMessage;
    buildDocumentMessage = encodeDocumentMessage;
    buildStickerMessage = encodeStickerMessage;
    buildReactionMessage = encodeReactionMessage;
    buildEditMessage = encodeEditMessage;
    buildRevokeMessage = encodeRevokeMessage;
    buildMessageApplication = encodeMessageApplication;
    buildMessageTransport = encodeMessageTransport;
}
//# sourceMappingURL=e2ee-client.js.map