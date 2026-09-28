/**
 * E2EE DeviceStore - Layer 5
 *
 * Persists all Signal Protocol key material to a JSON file.
 * JSON schema is compatible with bridge-go DeviceJSON so existing device
 * files can be imported without re-registration.
 *
 * Implements the @signalapp/libsignal-client store interfaces:
 *   IdentityKeyStore, SessionStore, PreKeyStore, SignedPreKeyStore, SenderKeyStore
 */
import { randomBytes } from "node:crypto";
import { randomUUID } from "node:crypto";
import { IdentityKeyPair, KyberPreKeyRecord, PreKeyRecord, PrivateKey, ProtocolAddress, PublicKey, SenderKeyRecord, SessionRecord, SignedPreKeyRecord, } from "@signalapp/libsignal-client";
import { logger } from "../../utils/logger.js";
import { DEVICE_STORE_SCHEMA_VERSION, base64RecordFromMap, decodeBase64, encodeBase64, mapFromBase64Record, migrateDeviceJSON, parseDeviceJSON, } from "./device-json.js";
import { readDeviceJSONFile, writeDeviceJSONFile } from "./device-repository.js";
/** Cast for strict libsignal params */
const u8 = (b) => Buffer.isBuffer(b) ? b : Buffer.from(b.buffer, b.byteOffset, b.byteLength);
// DeviceStore
export class DeviceStore {
    identities = new Map();
    sessions = new Map();
    preKeys = new Map();
    signedPreKeys = new Map();
    senderKeys = new Map();
    kyberKeys = new Map();
    // Noise transport key (not Signal - used in Noise XX handshake)
    noiseKeyPriv;
    // Signal identity
    identityKeyPriv;
    signedPreKeyPriv;
    signedPreKeyId;
    signedPreKeySig;
    registrationId;
    // Messenger-specific
    advSecretKey;
    facebookUUID;
    jidUser;
    jidDevice;
    nextPreKeyId;
    // Test helper: when true, skip identity trust checks (TOFU bypass)
    autoTrust = false;
    path;
    onDataChanged;
    constructor(path) {
        this.path = path;
        // Will be populated by factory methods
        this.noiseKeyPriv = Buffer.alloc(32);
        this.identityKeyPriv = Buffer.alloc(32);
        this.signedPreKeyPriv = Buffer.alloc(32);
        this.signedPreKeyId = 1;
        this.signedPreKeySig = Buffer.alloc(64);
        this.registrationId = 0;
        this.advSecretKey = Buffer.alloc(32);
        this.facebookUUID = "";
        this.nextPreKeyId = 1;
    }
    // Factory methods
    /** Create or load from a JSON file path. */
    /** Persist the Messenger JID assigned to this registered E2EE device. */
    setJIDs(id1, id2) {
        const jid = id1 || id2;
        const [userPart = "", server = ""] = jid.split("@");
        if (server !== "msgr" || !userPart)
            return;
        const colonIdx = userPart.indexOf(":");
        const dotIdx = userPart.indexOf(".");
        const userEnd = dotIdx !== -1 ? dotIdx : (colonIdx !== -1 ? colonIdx : userPart.length);
        const user = userPart.slice(0, userEnd) || userPart;
        const rawDevice = colonIdx !== -1
            ? userPart.slice(colonIdx + 1)
            : (dotIdx !== -1 ? userPart.slice(dotIdx + 1) : "0");
        const device = Number(rawDevice) || 0;
        let changed = false;
        if (user && this.jidUser !== user) {
            this.jidUser = user;
            changed = true;
        }
        if (device > 0 && this.jidDevice !== device) {
            this.jidDevice = device;
            changed = true;
        }
        if (changed)
            this.saveToFile();
    }
    static async fromFile(path) {
        const ds = new DeviceStore(path);
        const json = readDeviceJSONFile(path);
        if (json) {
            await ds.loadJSON(json);
        }
        else {
            await ds.initNew();
            ds.saveToFile();
        }
        return ds;
    }
    /** Load from a JSON string (no file I/O). */
    static async fromData(json, onDataChanged) {
        const ds = new DeviceStore("");
        ds.onDataChanged = onDataChanged;
        await ds.loadJSON(parseDeviceJSON(json));
        return ds;
    }
    /** Create a fresh in-memory device (nothing persisted).
     *  onDataChanged mirrors the fromData() contract: the callback fires on every
     *  saveToFile() call so the consumer can persist new key material without the
     *  library touching the filesystem. */
    static async memoryOnly(onDataChanged) {
        const ds = new DeviceStore("");
        ds.onDataChanged = onDataChanged;
        await ds.initNew();
        return ds;
    }
    // Init / load
    async initNew() {
        const { PrivateKey: PK, IdentityKeyPair: IKP } = await import("@signalapp/libsignal-client");
        this.noiseKeyPriv = randomBytes(32);
        // Generate X25519 identity key
        const identityPriv = PK.generate();
        this.identityKeyPriv = Buffer.from(identityPriv.serialize());
        // Generate signed prekey (also X25519, signed by identity key)
        const signedPreKeyPriv = PK.generate();
        this.signedPreKeyPriv = Buffer.from(signedPreKeyPriv.serialize());
        this.signedPreKeyId = 1;
        // Sign the signed prekey public key using identity key
        this.signedPreKeySig = Buffer.from(identityPriv.sign(signedPreKeyPriv.getPublicKey().serialize()));
        // Registration ID: random 14-bit uint (range 1–16380)
        const buf = randomBytes(2);
        this.registrationId = ((buf.readUInt16BE(0) & 0x3fff) || 1);
        this.advSecretKey = randomBytes(32);
        this.facebookUUID = randomUUID();
        logger.debug("DeviceStore", "Generated new Facebook UUID:", this.facebookUUID);
        this.nextPreKeyId = 1;
    }
    async loadJSON(input) {
        const d = migrateDeviceJSON(input);
        this.noiseKeyPriv = decodeBase64(d.noise_key_priv);
        this.identityKeyPriv = decodeBase64(d.identity_key_priv);
        this.signedPreKeyPriv = decodeBase64(d.signed_pre_key_priv);
        this.signedPreKeyId = d.signed_pre_key_id;
        this.signedPreKeySig = decodeBase64(d.signed_pre_key_sig);
        this.registrationId = d.registration_id;
        this.advSecretKey = decodeBase64(d.adv_secret_key);
        this.facebookUUID = d.facebook_uuid;
        this.jidUser = d.jid_user;
        this.jidDevice = d.jid_device;
        this.nextPreKeyId = d.next_pre_key_id;
        this.identities = mapFromBase64Record(d.identities, (key) => key);
        this.sessions = mapFromBase64Record(d.sessions, (key) => key);
        this.preKeys = mapFromBase64Record(d.pre_keys, Number);
        this.senderKeys = mapFromBase64Record(d.sender_keys, (key) => key);
        this.signedPreKeys = mapFromBase64Record(d.signed_pre_keys, Number);
    }
    // Serialization
    toJSON() {
        const d = {
            schema_version: DEVICE_STORE_SCHEMA_VERSION,
            noise_key_priv: encodeBase64(this.noiseKeyPriv),
            identity_key_priv: encodeBase64(this.identityKeyPriv),
            signed_pre_key_priv: encodeBase64(this.signedPreKeyPriv),
            signed_pre_key_id: this.signedPreKeyId,
            signed_pre_key_sig: encodeBase64(this.signedPreKeySig),
            registration_id: this.registrationId,
            adv_secret_key: encodeBase64(this.advSecretKey),
            facebook_uuid: this.facebookUUID,
            next_pre_key_id: this.nextPreKeyId,
            identities: base64RecordFromMap(this.identities),
            sessions: base64RecordFromMap(this.sessions),
            pre_keys: base64RecordFromMap(this.preKeys),
            sender_keys: base64RecordFromMap(this.senderKeys),
            signed_pre_keys: base64RecordFromMap(this.signedPreKeys),
        };
        if (this.jidUser)
            d.jid_user = this.jidUser;
        if (this.jidDevice)
            d.jid_device = this.jidDevice;
        return d;
    }
    getData() {
        return JSON.stringify(this.toJSON(), null, 2);
    }
    saveToFile() {
        if (this.path) {
            writeDeviceJSONFile(this.path, this.getData());
        }
        else if (this.onDataChanged) {
            this.onDataChanged(this.getData());
        }
    }
    getIdentityPublicKey() {
        return Buffer.from(PrivateKey.deserialize(u8(this.identityKeyPriv)).getPublicKey().serialize()).subarray(1);
    }
    getIdentityPrivateKey() {
        return this.identityKeyPriv;
    }
    getSignedPreKeyPublicKey() {
        return Buffer.from(PrivateKey.deserialize(u8(this.signedPreKeyPriv)).getPublicKey().serialize()).subarray(1);
    }
    // libsignal IdentityKeyStore
    async getIdentityKey() {
        return PrivateKey.deserialize(u8(this.identityKeyPriv));
    }
    async _getIdentityKey() {
        const key = PrivateKey.deserialize(u8(this.identityKeyPriv));
        return key._nativeHandle;
    }
    async getLocalRegistrationId() {
        return this.registrationId;
    }
    async _getLocalRegistrationId() {
        return this.registrationId;
    }
    async _saveIdentity(name, key) {
        return this.saveIdentity(ProtocolAddress._fromNativeHandle(name), PublicKey._fromNativeHandle(key));
    }
    async saveIdentity(name, key) {
        const addr = name.toString();
        const existing = this.identities.get(addr);
        const keyBytes = key.serialize();
        const changed = existing == null || !Buffer.from(existing).equals(Buffer.from(keyBytes));
        this.identities.set(addr, new Uint8Array(keyBytes));
        this.saveToFile();
        return changed;
    }
    async isTrustedIdentity(name, key, _direction) {
        if (this.autoTrust)
            return true;
        const addr = name.toString();
        const existing = this.identities.get(addr);
        if (existing == null)
            return true; // First use -> trust on first use (TOFU)
        return Buffer.from(existing).equals(Buffer.from(key.serialize()));
    }
    async _isTrustedIdentity(name, key, sending) {
        // Synchronous version for Rust bridge
        const addr = ProtocolAddress._fromNativeHandle(name).toString();
        if (this.autoTrust)
            return true;
        const existing = this.identities.get(addr);
        if (existing == null)
            return true;
        const pub = PublicKey._fromNativeHandle(key);
        return Buffer.from(existing).equals(Buffer.from(pub.serialize()));
    }
    async getIdentity(name) {
        const bytes = this.identities.get(name.toString());
        if (!bytes)
            return null;
        return PublicKey.deserialize(Buffer.from(bytes));
    }
    async _getIdentity(name) {
        const key = await this.getIdentity(ProtocolAddress._fromNativeHandle(name));
        return key ? key._nativeHandle : null;
    }
    // libsignal SessionStore
    async saveSession(name, record) {
        this.sessions.set(name.toString(), record.serialize());
        this.saveToFile();
    }
    async _saveSession(name, record) {
        return this.saveSession(ProtocolAddress._fromNativeHandle(name), SessionRecord._fromNativeHandle(record));
    }
    async getSession(name) {
        const bytes = this.sessions.get(name.toString());
        if (!bytes)
            return null;
        return SessionRecord.deserialize(Buffer.from(bytes));
    }
    async _getSession(name) {
        const r = await this.getSession(ProtocolAddress._fromNativeHandle(name));
        return r ? r._nativeHandle : null;
    }
    async getExistingSessions(addresses) {
        const records = [];
        for (const addr of addresses) {
            const r = await this.getSession(addr);
            if (r)
                records.push(r);
        }
        return records;
    }
    // libsignal PreKeyStore
    async savePreKey(id, record) {
        logger.debug("DeviceStore", `savePreKey: ID=${id}`);
        this.preKeys.set(id, record.serialize());
        this.saveToFile();
    }
    async _savePreKey(id, record) {
        return this.savePreKey(id, PreKeyRecord._fromNativeHandle(record));
    }
    async getPreKey(id) {
        const bytes = this.preKeys.get(id);
        if (!bytes)
            throw new Error(`PreKey ${id} not found`);
        return PreKeyRecord.deserialize(Buffer.from(bytes));
    }
    async _getPreKey(id) {
        const r = await this.getPreKey(id);
        return r._nativeHandle;
    }
    async removePreKey(id) {
        this.preKeys.delete(id);
        this.saveToFile();
    }
    async _removePreKey(id) {
        return this.removePreKey(id);
    }
    // libsignal SignedPreKeyStore
    async saveSignedPreKey(id, record) {
        this.signedPreKeys.set(id, Buffer.from(record.serialize()));
        this.signedPreKeyId = id; // Keep track of latest
        this.saveToFile();
    }
    async _saveSignedPreKey(id, record) {
        return this.saveSignedPreKey(id, SignedPreKeyRecord._fromNativeHandle(record));
    }
    async getSignedPreKey(id) {
        logger.debug("DeviceStore", `getSignedPreKey called for ID: ${id} (type: ${typeof id})`);
        logger.debug("DeviceStore", `Current signedPreKeys IDs:`, Array.from(this.signedPreKeys.keys()));
        const bytes = this.signedPreKeys.get(id);
        if (!bytes) {
            logger.debug("DeviceStore", `Key ${id} not found in map.`);
            // Fallback for transition if we only have the old fields
            if (id === this.signedPreKeyId && this.signedPreKeyPriv && this.signedPreKeySig) {
                logger.debug("DeviceStore", `Using fallback for key ${id}`);
                const priv = PrivateKey.deserialize(u8(this.signedPreKeyPriv));
                return SignedPreKeyRecord.new(this.signedPreKeyId, 0, priv.getPublicKey(), priv, u8(this.signedPreKeySig));
            }
            throw new Error(`SignedPreKey ${id} not found`);
        }
        return SignedPreKeyRecord.deserialize(u8(bytes));
    }
    async _getSignedPreKey(id) {
        const r = await this.getSignedPreKey(id);
        return r._nativeHandle;
    }
    // libsignal SenderKeyStore
    async saveSenderKey(senderAddress, distributionId, record) {
        const key = `${senderAddress.toString()}::${distributionId}`;
        logger.debug("DeviceStore", `saveSenderKey: ${key}`);
        this.senderKeys.set(key, record.serialize());
        this.saveToFile();
    }
    async _saveSenderKey(sender, distributionId, record) {
        return this.saveSenderKey(ProtocolAddress._fromNativeHandle(sender), distributionId.toString(), SenderKeyRecord._fromNativeHandle(record));
    }
    async getSenderKey(senderAddress, distributionId) {
        const key = `${senderAddress.toString()}::${distributionId}`;
        const bytes = this.senderKeys.get(key);
        logger.debug("DeviceStore", `getSenderKey: ${key}, found=${!!bytes}`);
        if (!bytes)
            return null;
        return SenderKeyRecord.deserialize(Buffer.from(bytes));
    }
    listSenderKeyDistributionIds(senderAddress) {
        const prefix = `${senderAddress.toString()}::`;
        const distributionIds = [];
        for (const key of this.senderKeys.keys()) {
            const keyString = String(key);
            if (keyString.startsWith(prefix)) {
                distributionIds.push(keyString.slice(prefix.length));
            }
        }
        return distributionIds;
    }
    async _getSenderKey(sender, distributionId) {
        const r = await this.getSenderKey(ProtocolAddress._fromNativeHandle(sender), distributionId.toString());
        return r ? r._nativeHandle : null;
    }
    // libsignal KyberPreKeyStore (Memory only - Messenger doesn't use Kyber)
    async saveKyberPreKey(id, record) {
        this.kyberKeys.set(id, Buffer.from(record.serialize()));
    }
    async _saveKyberPreKey(id, record) {
        return this.saveKyberPreKey(id, KyberPreKeyRecord._fromNativeHandle(record));
    }
    async getKyberPreKey(id) {
        const data = this.kyberKeys.get(id);
        if (!data)
            throw new Error(`Kyber pre-key ${id} not found`);
        return KyberPreKeyRecord.deserialize(u8(data));
    }
    async _getKyberPreKey(id) {
        const r = await this.getKyberPreKey(id);
        return r._nativeHandle;
    }
    async markKyberPreKeyUsed(id) {
        this.kyberKeys.delete(id);
    }
    async _markKyberPreKeyUsed(id) {
        return this.markKyberPreKeyUsed(id);
    }
    // Convenience: build IdentityKeyPair for libsignal operations
    async getIdentityKeyPair() {
        // getIdentityKeyPair() is a concrete method in IdentityKeyStore base class
        // that calls getIdentityKey() - replicate it here since we use implements
        const priv = await this.getIdentityKey();
        return new IdentityKeyPair(priv.getPublicKey(), priv);
    }
    /** Get a fresh unused prekey ID and bump the counter */
    allocPreKeyId() {
        return this.nextPreKeyId++;
    }
    /** True if store has an established session for this address */
    hasSession(address) {
        return this.sessions.has(address);
    }
    getPreKeyCount() {
        return this.preKeys.size;
    }
}
//# sourceMappingURL=device-store.js.map