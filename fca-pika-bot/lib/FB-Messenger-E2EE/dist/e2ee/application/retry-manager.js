import { parseMessengerJid, sameMessengerUser } from "./fanout-planner.js";
import { encodeNode, marshal } from "../transport/binary/wa-binary.js";
import { now, str } from "../../utils/fca-utils.js";
import { logger } from "../../utils/logger.js";
/** Handles Messenger E2EE retry receipts using recent outbound encrypted payloads. */
export class E2EERetryManager {
    opts;
    constructor(opts) {
        this.opts = opts;
    }
    async handleReceipt(node) {
        const retryNode = this.findChild(node, "retry");
        const messageId = str(retryNode?.attrs?.id || node.attrs.id);
        if (!messageId)
            return;
        const cached = this.opts.cache.get(messageId);
        if (!cached) {
            logger.warn("E2EERetryManager", `Received retry receipt for unknown/out-of-cache E2EE message ${messageId}`);
            return;
        }
        const requesterJid = this.resolveRetryRequesterJid(node, cached);
        if (!requesterJid) {
            logger.warn("E2EERetryManager", `Cannot resolve retry requester for E2EE message ${messageId}`);
            return;
        }
        const retryCount = Number(retryNode?.attrs?.count ?? "1") || 1;
        if (retryCount >= 10) {
            logger.warn("E2EERetryManager", `Ignoring retry receipt #${retryCount} for ${messageId}`);
            return;
        }
        const e2eeClient = this.opts.getClient();
        const selfJid = this.opts.getSelfJid();
        const retryBundle = this.preKeyBundleFromRetryReceipt(node, requesterJid);
        if (retryBundle) {
            await e2eeClient.establishSession(requesterJid, retryBundle);
        }
        else if (!(await e2eeClient.hasSession(requesterJid))) {
            const bundle = await this.opts.getPreKeyBundle(requesterJid);
            await e2eeClient.establishSession(requesterJid, bundle);
        }
        const t = String(retryNode?.attrs?.t || node.attrs.t || Math.floor(now() / 1000));
        let encrypted;
        const attrs = {
            to: cached.chatJid,
            type: cached.messageType,
            id: messageId,
            t,
        };
        if (cached.kind === "group") {
            attrs.participant = requesterJid;
            const skdm = await e2eeClient.createSenderKeyDistributionPayload(cached.chatJid, selfJid);
            encrypted = await e2eeClient.encryptMessageAppForDevice(requesterJid, selfJid, cached.messageApp, {
                skdm,
                backupDirective: { messageId, actionType: "UPSERT" },
            });
        }
        else {
            attrs.device_fanout = "false";
            if (node.attrs.participant)
                attrs.participant = node.attrs.participant;
            encrypted = await e2eeClient.encryptMessageAppForDevice(requesterJid, selfJid, cached.messageApp, {
                dsm: sameMessengerUser(requesterJid, selfJid) ? { destinationJid: cached.chatJid, phash: "" } : undefined,
            });
        }
        const msgNode = encodeNode("message", attrs, [
            encodeNode("enc", { v: "3", type: encrypted.type, count: String(retryCount) }, encrypted.ciphertext),
            encodeNode("franking", {}, [
                encodeNode("franking_tag", {}, cached.frankingTag),
            ]),
        ]);
        await this.opts.getSocket()?.sendFrame(marshal(msgNode));
        logger.info("E2EERetryManager", `Resent E2EE message ${messageId} for retry #${retryCount} to ${requesterJid}`);
    }
    resolveRetryRequesterJid(node, cached) {
        if (cached.kind === "group") {
            return str(node.attrs.participant || node.attrs.recipient);
        }
        return str(node.attrs.participant || node.attrs.from || node.attrs.recipient || cached.chatJid);
    }
    preKeyBundleFromRetryReceipt(node, jid) {
        const keysNode = this.findChild(node, "keys");
        if (!keysNode)
            return null;
        const registration = this.findChild(node, "registration")?.content;
        const identity = this.findChild(keysNode, "identity")?.content;
        const keyNode = this.findChild(keysNode, "key");
        const skeyNode = this.findChild(keysNode, "skey");
        const signedPreKeyId = this.findChild(skeyNode, "id")?.content;
        const signedPreKeyValue = this.findChild(skeyNode, "value")?.content;
        const signedPreKeySignature = this.findChild(skeyNode, "signature")?.content;
        const preKeyId = this.findChild(keyNode, "id")?.content;
        const preKeyValue = this.findChild(keyNode, "value")?.content;
        if (!Buffer.isBuffer(registration) || !Buffer.isBuffer(identity) || !Buffer.isBuffer(signedPreKeyValue) || !Buffer.isBuffer(signedPreKeySignature)) {
            return null;
        }
        const bundle = {
            registrationId: registration.length === 4 ? registration.readUInt32BE(0) : 0,
            deviceId: parseMessengerJid(jid).device,
            identityKey: this.keyWithSignalPrefix(identity),
            signedPreKey: {
                keyId: this.readSignalKeyId(signedPreKeyId),
                publicKey: this.keyWithSignalPrefix(signedPreKeyValue),
                signature: signedPreKeySignature,
            },
        };
        if (Buffer.isBuffer(preKeyValue)) {
            bundle.preKey = {
                keyId: this.readSignalKeyId(preKeyId),
                publicKey: this.keyWithSignalPrefix(preKeyValue),
            };
        }
        return bundle;
    }
    findChild(node, tag) {
        if (!node)
            return null;
        if (node.tag === tag)
            return node;
        const children = Array.isArray(node.content) ? node.content : [];
        for (const child of children) {
            const found = this.findChild(child, tag);
            if (found)
                return found;
        }
        return null;
    }
    keyWithSignalPrefix(value) {
        return value.length === 32 ? Buffer.concat([Buffer.from([5]), value]) : value;
    }
    readSignalKeyId(value) {
        if (!Buffer.isBuffer(value) || value.length === 0)
            return 0;
        return value.readUIntBE(0, Math.min(value.length, 3));
    }
}
//# sourceMappingURL=retry-manager.js.map