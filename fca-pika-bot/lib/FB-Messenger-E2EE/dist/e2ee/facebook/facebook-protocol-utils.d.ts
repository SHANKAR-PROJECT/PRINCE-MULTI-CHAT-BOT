import { PrivateKey } from '@signalapp/libsignal-client';
/**
 * Facebook-specific Protocol Utilities
 *
 * This module contains helpers for handling Facebook's variant of the Signal protocol,
 * including varint encoding/decoding, UUID manipulation, and signature spoofing.
 */
export interface FBProtobufSKMSG {
    id: number;
    iteration: number;
    ciphertext: Buffer;
}
export interface FBProtobufSKDM {
    chainId: number;
    iteration: number;
    chainKey: Buffer;
    signingPublicKey?: Buffer;
}
/**
 * Encodes a number into a varint (variable-length integer).
 * Uses arithmetic operations to safely handle large 32-bit unsigned integers.
 */
export declare function encodeVarint(v: number): Buffer;
/**
 * Decodes a varint from a buffer at a given position.
 */
export declare function decodeVarint(buf: Buffer | Uint8Array, pos: number): {
    value: number;
    length: number;
};
/**
 * Converts a 16-byte UUID buffer to a string.
 */
export declare function uuidStringify(buf: Buffer | Uint8Array): string;
/**
 * Parses a UUID string into a 16-byte buffer.
 */
export declare function uuidParse(uuid: string): Buffer;
/**
 * Generates a deterministic Mock Private Key based on the sender's JID.
 * This is used to satisfy libsignal-client's signature requirements for FB messages.
 */
export declare function getMockPrivateKey(jid: string): PrivateKey;
/**
 * Derives a stable distributionId (UUID) from a group and sender JID.
 * Facebook often lacks the distributionId in SKDM packets.
 */
export declare function stableDistributionId(groupJid: string, senderJid: string): string;
/**
 * Parses a Facebook-style Protobuf SKMSG.
 */
export declare function parseFBProtobufSKMSG(buf: Buffer): FBProtobufSKMSG | null;
/**
 * Parses a Facebook-style Protobuf SKDM.
 */
export declare function parseFBProtobufSKDM(buf: Buffer): FBProtobufSKDM | null;
/**
 * Re-encodes a Facebook-style SenderKeyMessage into a standard Signal Protobuf.
 * FB messages often lack a signature and use a different tag structure.
 */
export declare function wrapAsSignalSKMSG(params: {
    distributionId: string;
    id: number;
    iteration: number;
    ciphertext: Buffer;
    senderJid: string;
}): Buffer;
//# sourceMappingURL=facebook-protocol-utils.d.ts.map