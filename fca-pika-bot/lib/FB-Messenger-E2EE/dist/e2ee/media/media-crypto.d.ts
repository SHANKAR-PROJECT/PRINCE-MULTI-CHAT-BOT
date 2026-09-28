/**
 * E2EE Media Crypto - Layer 4
 *
 * Implements the AES-256-CBC + HMAC-SHA256 + HKDF media scheme.
 *
 * No Signal Protocol needed here - this is pure symmetric crypto.
 */
import type { DecryptMediaOptions, EncryptMediaResult, MediaKeys } from "../../models/media.js";
export type { DecryptMediaOptions, EncryptMediaResult, MediaKeys };
export declare const MediaType: {
    readonly image: "WhatsApp Image Keys";
    readonly video: "WhatsApp Video Keys";
    readonly audio: "WhatsApp Audio Keys";
    readonly document: "WhatsApp Document Keys";
    readonly sticker: "WhatsApp Image Keys";
    readonly history: "WhatsApp History Keys";
    readonly appstate: "WhatsApp App State Keys";
};
export type MediaTypeKey = keyof typeof MediaType;
export declare const MmsType: Record<MediaTypeKey, string>;
/**
 * HKDF-SHA256 expand of mediaKey into iv + cipherKey + macKey + refKey (112 bytes total).
 */
export declare function expandMediaKey(mediaKey: Buffer, type: MediaTypeKey): MediaKeys;
/**
 * Encrypt media for upload.
 */
export declare function encryptMedia(plaintext: Buffer, type: MediaTypeKey): EncryptMediaResult;
/**
 * Decrypt downloaded E2EE media.
 */
export declare function decryptMedia(opts: DecryptMediaOptions): Buffer;
/** SHA256 helper */
export declare function sha256(data: Buffer): Buffer;
//# sourceMappingURL=media-crypto.d.ts.map