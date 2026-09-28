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
import { Direction, IdentityKeyPair, IdentityKeyStore, KyberPreKeyRecord, KyberPreKeyStore, PreKeyRecord, PreKeyStore, PrivateKey, ProtocolAddress, PublicKey, SenderKeyRecord, SenderKeyStore, SessionRecord, SessionStore, SignedPreKeyRecord, SignedPreKeyStore } from "@signalapp/libsignal-client";
import type { DeviceJSON, NoiseKeyPair, ProtocolAddressStr, SenderKeyId } from "../../models/e2ee.js";
export type { DeviceJSON, NoiseKeyPair, ProtocolAddressStr, SenderKeyId };
export declare class DeviceStore implements IdentityKeyStore, SessionStore, PreKeyStore, SignedPreKeyStore, SenderKeyStore, KyberPreKeyStore {
    private identities;
    private sessions;
    private preKeys;
    private signedPreKeys;
    private senderKeys;
    private kyberKeys;
    noiseKeyPriv: Buffer;
    private identityKeyPriv;
    signedPreKeyPriv: Buffer;
    signedPreKeyId: number;
    signedPreKeySig: Buffer;
    registrationId: number;
    advSecretKey: Buffer;
    facebookUUID: string;
    jidUser?: string;
    jidDevice?: number;
    nextPreKeyId: number;
    autoTrust: boolean;
    private readonly path;
    private onDataChanged?;
    private constructor();
    /** Create or load from a JSON file path. */
    /** Persist the Messenger JID assigned to this registered E2EE device. */
    setJIDs(id1: string, id2: string): void;
    static fromFile(path: string): Promise<DeviceStore>;
    /** Load from a JSON string (no file I/O). */
    static fromData(json: string, onDataChanged?: (json: string) => void): Promise<DeviceStore>;
    /** Create a fresh in-memory device (nothing persisted).
     *  onDataChanged mirrors the fromData() contract: the callback fires on every
     *  saveToFile() call so the consumer can persist new key material without the
     *  library touching the filesystem. */
    static memoryOnly(onDataChanged?: (json: string) => void): Promise<DeviceStore>;
    private initNew;
    private loadJSON;
    toJSON(): DeviceJSON;
    getData(): string;
    saveToFile(): void;
    getIdentityPublicKey(): Buffer;
    getIdentityPrivateKey(): Buffer;
    getSignedPreKeyPublicKey(): Buffer;
    getIdentityKey(): Promise<PrivateKey>;
    _getIdentityKey(): Promise<any>;
    getLocalRegistrationId(): Promise<number>;
    _getLocalRegistrationId(): Promise<number>;
    _saveIdentity(name: any, key: any): Promise<boolean>;
    saveIdentity(name: ProtocolAddress, key: PublicKey): Promise<boolean>;
    isTrustedIdentity(name: ProtocolAddress, key: PublicKey, _direction: Direction): Promise<boolean>;
    _isTrustedIdentity(name: any, key: any, sending: boolean): Promise<boolean>;
    getIdentity(name: ProtocolAddress): Promise<PublicKey | null>;
    _getIdentity(name: any): Promise<any>;
    saveSession(name: ProtocolAddress, record: SessionRecord): Promise<void>;
    _saveSession(name: any, record: any): Promise<void>;
    getSession(name: ProtocolAddress): Promise<SessionRecord | null>;
    _getSession(name: any): Promise<any>;
    getExistingSessions(addresses: ProtocolAddress[]): Promise<SessionRecord[]>;
    savePreKey(id: number, record: PreKeyRecord): Promise<void>;
    _savePreKey(id: number, record: any): Promise<void>;
    getPreKey(id: number): Promise<PreKeyRecord>;
    _getPreKey(id: number): Promise<any>;
    removePreKey(id: number): Promise<void>;
    _removePreKey(id: number): Promise<void>;
    saveSignedPreKey(id: number, record: SignedPreKeyRecord): Promise<void>;
    _saveSignedPreKey(id: number, record: any): Promise<void>;
    getSignedPreKey(id: number): Promise<SignedPreKeyRecord>;
    _getSignedPreKey(id: number): Promise<any>;
    saveSenderKey(senderAddress: ProtocolAddress, distributionId: string, record: SenderKeyRecord): Promise<void>;
    _saveSenderKey(sender: any, distributionId: any, record: any): Promise<void>;
    getSenderKey(senderAddress: ProtocolAddress, distributionId: string): Promise<SenderKeyRecord>;
    listSenderKeyDistributionIds(senderAddress: ProtocolAddress): string[];
    _getSenderKey(sender: any, distributionId: any): Promise<any>;
    saveKyberPreKey(id: number, record: KyberPreKeyRecord): Promise<void>;
    _saveKyberPreKey(id: number, record: any): Promise<void>;
    getKyberPreKey(id: number): Promise<KyberPreKeyRecord>;
    _getKyberPreKey(id: number): Promise<any>;
    markKyberPreKeyUsed(id: number): Promise<void>;
    _markKyberPreKeyUsed(id: number): Promise<void>;
    getIdentityKeyPair(): Promise<IdentityKeyPair>;
    /** Get a fresh unused prekey ID and bump the counter */
    allocPreKeyId(): number;
    /** True if store has an established session for this address */
    hasSession(address: string): boolean;
    getPreKeyCount(): number;
}
//# sourceMappingURL=device-store.d.ts.map