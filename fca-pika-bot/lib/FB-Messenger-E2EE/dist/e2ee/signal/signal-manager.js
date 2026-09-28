/**
 * E2EE Signal Manager - Layer 2 (Signal Protocol)
 *
 * Handles all Signal Protocol encrypt/decrypt operations for:
 *   - DM (1-to-1): X3DH session establishment + Double Ratchet
 *   - Group: Sender Key distribution + group cipher
 */
import { ProtocolAddress, SenderKeyDistributionMessage, CiphertextMessageType, SignalMessage, PreKeySignalMessage, signalEncrypt, signalDecrypt, signalDecryptPreKey, processPreKeyBundle, groupEncrypt, groupDecrypt, processSenderKeyDistributionMessage, SenderKeyMessage, } from "@signalapp/libsignal-client";
import { randomUUID } from "node:crypto";
import { buildPreKeyBundle } from "./prekey-manager.js";
import { wrapAsSignalSKMSG, parseFBProtobufSKMSG, stableDistributionId, uuidStringify, } from "../facebook/facebook-protocol-utils.js";
import { logger } from "../../utils/logger.js";
/**
 * Cast for strict libsignal params.
 * Converts Uint8Array to Buffer if needed.
 */
const u8 = (b) => {
    if (!b)
        return Buffer.alloc(0);
    return Buffer.isBuffer(b) ? b : Buffer.from(b.buffer, b.byteOffset, b.byteLength);
};
// Address helpers
/**
 * Build a ProtocolAddress from a Messenger/WhatsApp JID string.
 * Format: "user.agent:device@server" or "user.agent@server".
 * The agent suffix is part of the Signal user ID; the device suffix is the Signal device ID.
 */
export function jidToAddress(jid) {
    const [userPartRaw = jid, server = ""] = jid.split("@");
    // Messenger FBJID stores the device in the FBJID device field. Our decoder
    // represents that as either user.device@msgr or user:device@msgr, while
    // participant hashes may use ADString form user.0:device@msgr. In all cases
    // the Signal username is the bare FBID and the Signal device is the device id.
    if (server === "msgr") {
        const colonIdx = userPartRaw.indexOf(":");
        const dotIdx = userPartRaw.indexOf(".");
        const userEnd = dotIdx !== -1 ? dotIdx : (colonIdx !== -1 ? colonIdx : userPartRaw.length);
        const user = userPartRaw.slice(0, userEnd) || userPartRaw;
        const rawDevice = colonIdx !== -1
            ? userPartRaw.slice(colonIdx + 1)
            : (dotIdx !== -1 ? userPartRaw.slice(dotIdx + 1) : "0");
        const device = Number(rawDevice) || 0;
        return ProtocolAddress.new(user, device);
    }
    const [userAndAgent = jid, rawDevicePart = ""] = userPartRaw.split(":");
    const [user = jid, rawAgentPart = ""] = userAndAgent.split(".");
    const signalUser = rawAgentPart ? `${user}_${rawAgentPart}` : user;
    const device = rawDevicePart ? Number(rawDevicePart) : 0;
    return ProtocolAddress.new(signalUser, device);
}
export function addressToJidKey(addr) {
    return `${addr.name()}:${addr.deviceId()}`;
}
function legacyJidToAddress(jid) {
    const [userPart] = jid.split("@");
    const [userAndAgent = jid, rawDevicePart = ""] = (userPart ?? jid).split(":");
    const [user = jid, rawAgentPart = ""] = userAndAgent.split(".");
    const signalUser = rawAgentPart ? `${user}_${rawAgentPart}` : user;
    const device = rawDevicePart ? Number(rawDevicePart) : 0;
    return ProtocolAddress.new(signalUser, device);
}
function addressCandidatesForJid(jid) {
    const candidates = [jidToAddress(jid), legacyJidToAddress(jid)];
    const seen = new Set();
    return candidates.filter((addr) => {
        const key = addr.toString();
        if (seen.has(key))
            return false;
        seen.add(key);
        return true;
    });
}
function listSenderKeyDistributionIds(store, senderAddr) {
    const list = store.listSenderKeyDistributionIds;
    return typeof list === "function" ? list.call(store, senderAddr) : [];
}
// DM - X3DH session establish + Double Ratchet encrypt/decrypt
/** Establish an outgoing session with a new contact using their prekey bundle (X3DH). */
export async function establishSession(store, recipient, rawBundle) {
    const bundle = buildPreKeyBundle(rawBundle);
    await processPreKeyBundle(bundle, recipient, store, store);
}
/** Encrypt plaintext for a DM recipient. */
export async function encryptDM(store, recipient, selfAddress, plaintext) {
    const cipherMsg = await signalEncrypt(u8(plaintext), recipient, store, store);
    const type = cipherMsg.type() === CiphertextMessageType.Whisper ? "msg" : "pkmsg";
    return { type, ciphertext: cipherMsg.serialize() };
}
/** Decrypt a normal Signal message (not first-message). */
export async function decryptDM(store, sender, ciphertext) {
    const msg = SignalMessage.deserialize(u8(ciphertext));
    return Buffer.from(await signalDecrypt(msg, sender, store, store));
}
/** Decrypt a PreKeySignalMessage (first message from sender). */
export async function decryptDMPreKey(store, sender, selfAddress, ciphertext) {
    const msg = PreKeySignalMessage.deserialize(u8(ciphertext));
    return Buffer.from(await signalDecryptPreKey(msg, sender, store, store, store, store, store));
}
// Group - Sender Key
/** Create or retrieve a SenderKeyDistributionMessage for the given group/sender. */
export async function createSenderKeyDistributionMessage(store, groupJid, senderJid) {
    const distributionId = randomUUID();
    const senderAddr = jidToAddress(senderJid);
    const skdm = await SenderKeyDistributionMessage.create(senderAddr, distributionId, store);
    return { skdm, distributionId };
}
/**
 * Process a received SenderKeyDistributionMessage from a group member.
 * Handles both standard Signal and Facebook's signature-less variants.
 */
export async function processSKDM(store, senderJid, skdmBytes, groupJid) {
    const senderAddr = jidToAddress(senderJid);
    const buf = u8(skdmBytes);
    const processAndAlias = async (skdm) => {
        const distributionId = String(skdm.distributionId());
        await processSenderKeyDistributionMessage(senderAddr, skdm, store);
        // Some Facebook group SKMSG packets arrive without a usable distribution ID.
        // decryptGroup() rewraps those packets with stableDistributionId(group, sender).
        // Alias the freshly-processed SKDM record to that deterministic ID so the
        // immediately-following group decrypt can find the sender key state.
        if (groupJid) {
            const stableId = stableDistributionId(groupJid, senderJid);
            if (stableId !== distributionId) {
                const record = await store.getSenderKey(senderAddr, distributionId);
                if (record) {
                    await store.saveSenderKey(senderAddr, stableId, record);
                    logger.debug("signal-manager", `Aliased sender key ${distributionId} -> ${stableId} for ${senderJid} in ${groupJid}`);
                }
            }
        }
    };
    // Try the standard libsignal format first. Facebook captures we have so far
    // use the same 0x33-prefixed serialized message, so we should not invent our
    // own distribution ID or signing key when the library can parse it directly.
    try {
        await processAndAlias(SenderKeyDistributionMessage.deserialize(buf));
        return;
    }
    catch (primaryErr) {
        if (buf[0] === 0x33 && buf.length > 1) {
            await processAndAlias(SenderKeyDistributionMessage.deserialize(buf.slice(1)));
            return;
        }
        throw primaryErr;
    }
}
/** Encrypt plaintext for a group using sender key. */
export async function encryptGroup(store, groupJid, senderJid, plaintext, distributionId) {
    const activeDistributionId = distributionId ?? randomUUID();
    const senderAddr = jidToAddress(senderJid);
    const cipherMsg = await groupEncrypt(senderAddr, activeDistributionId, store, u8(plaintext));
    const buf = u8(cipherMsg.serialize());
    // If this is a Facebook-style SKMSG (0x33 prefix, signature-less), re-wrap into
    // a signed Signal SKMSG compatible with libsignal group decrypt expectations.
    if (buf && buf.length > 0 && buf[0] === 0x33) {
        try {
            // Try protobuf-style FB SKMSG first
            const parsed = parseFBProtobufSKMSG(buf.slice(1));
            if (parsed) {
                const wrapped = wrapAsSignalSKMSG({ distributionId: activeDistributionId, id: parsed.id, iteration: parsed.iteration, ciphertext: parsed.ciphertext, senderJid });
                return wrapped;
            }
            // Fallback: legacy binary FB SKMSG (distributionId(16) | id(4) | ct...)
            if (buf.length >= 21 && buf[1] !== 0x08) {
                const distId = uuidStringify(buf.slice(1, 17));
                const id = buf.readUInt32BE(17);
                const iteration = 0;
                const ct = buf.slice(21);
                const wrapped = wrapAsSignalSKMSG({ distributionId: distId, id, iteration, ciphertext: ct, senderJid });
                return wrapped;
            }
        }
        catch (e) {
            // fallback to raw buf
        }
    }
    return buf;
}
/** Decrypt a group SenderKeyMessage. */
export async function decryptGroup(store, senderJid, ciphertext, groupJid) {
    const senderAddrs = addressCandidatesForJid(senderJid);
    const senderAddr = senderAddrs[0];
    let buf = u8(ciphertext);
    let activeDistributionId;
    let rewrapInfo = null;
    // If it's a Facebook-style message (version 0x33, usually lacking 64-byte signature)
    if (buf[0] === 0x33) {
        try {
            const msg = SenderKeyMessage.deserialize(buf);
            activeDistributionId = String(msg.distributionId());
            // Already a valid Signal message
        }
        catch (e) {
            // Likely a Facebook signature-less message, needs re-encoding
            logger.debug("signal-manager", `Re-encoding Facebook-style SKMSG from ${senderJid}`);
            let id, iteration, ct, distId;
            if (buf.length >= 21 && buf[1] !== 0x08) {
                // Legacy Binary
                distId = uuidStringify(buf.slice(1, 17));
                id = buf.readUInt32BE(17);
                iteration = 0;
                ct = buf.slice(21);
            }
            else {
                // Protobuf Style
                const parsed = parseFBProtobufSKMSG(buf.slice(1));
                if (!parsed)
                    throw new Error("Failed to parse Facebook Protobuf SKMSG");
                id = parsed.id;
                iteration = parsed.iteration;
                ct = parsed.ciphertext;
                distId = stableDistributionId(groupJid || "unknown", senderJid);
            }
            activeDistributionId = distId;
            rewrapInfo = { id, iteration, ciphertext: ct };
            buf = wrapAsSignalSKMSG({ distributionId: distId, id, iteration, ciphertext: ct, senderJid });
        }
    }
    try {
        const result = await groupDecrypt(senderAddr, store, buf);
        return Buffer.from(result);
    }
    catch (primaryErr) {
        const tried = new Set([`${senderAddr.toString()}::${activeDistributionId ?? "original"}`]);
        // Migration fallback: older builds used a different Messenger JID ->
        // ProtocolAddress mapping (for example user.device@msgr became
        // user_device.0). Try the same serialized SKMSG against those legacy
        // sender-key namespaces before giving up.
        for (const candidateAddr of senderAddrs.slice(1)) {
            const attemptKey = `${candidateAddr.toString()}::${activeDistributionId ?? "original"}`;
            if (tried.has(attemptKey))
                continue;
            tried.add(attemptKey);
            try {
                const result = await groupDecrypt(candidateAddr, store, buf);
                logger.debug("signal-manager", `groupDecrypt succeeded with legacy sender address ${candidateAddr.toString()}`);
                return Buffer.from(result);
            }
            catch (candidateErr) {
                logger.debug("signal-manager", `groupDecrypt fallback failed for ${attemptKey}: ${candidateErr.message}`);
            }
        }
        // Facebook protobuf SKMSGs do not carry a distribution ID.  The primary
        // path uses a deterministic placeholder and processSKDM aliases fresh SKDMs
        // to it, but existing stores may already have the right sender-key record
        // under the real distribution ID. Rewrap the same ciphertext with each known
        // distribution ID for this sender and let libsignal try the matching state.
        if (rewrapInfo) {
            for (const candidateAddr of senderAddrs) {
                for (const distributionId of listSenderKeyDistributionIds(store, candidateAddr)) {
                    const attemptKey = `${candidateAddr.toString()}::${distributionId}`;
                    if (tried.has(attemptKey))
                        continue;
                    tried.add(attemptKey);
                    const candidateBuf = wrapAsSignalSKMSG({
                        distributionId,
                        id: rewrapInfo.id,
                        iteration: rewrapInfo.iteration,
                        ciphertext: rewrapInfo.ciphertext,
                        senderJid,
                    });
                    try {
                        const result = await groupDecrypt(candidateAddr, store, candidateBuf);
                        logger.debug("signal-manager", `groupDecrypt succeeded with sender key ${attemptKey}`);
                        return Buffer.from(result);
                    }
                    catch (candidateErr) {
                        logger.debug("signal-manager", `groupDecrypt fallback failed for ${attemptKey}: ${candidateErr.message}`);
                    }
                }
            }
        }
        logger.error("signal-manager", `groupDecrypt failed: ${primaryErr.message} (op: ${primaryErr.operation})`);
        throw primaryErr;
    }
}
/** Check if a session exists for a given address. */
export async function hasSession(store, address) {
    const record = await store.getSession(address);
    return record != null;
}
//# sourceMappingURL=signal-manager.js.map