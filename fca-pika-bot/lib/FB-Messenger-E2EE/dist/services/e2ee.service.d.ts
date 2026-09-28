/**
 * E2EEService - extension point for end-to-end encrypted media operations.
 *
 * The JS/TS side of this bridge keeps E2EE media upload/download separate
 * from the non-E2EE Messenger gateway. fca-unofficial speaks to the
 * standard Messenger LightSpeed API (non-E2EE) only.
 *
 * This service therefore acts as a typed facade that:
 *  1. Documents the contract (what operations are expected, their inputs/outputs).
 *  2. Provides an extension point where a future native-addon or WASM layer
 *     can be plugged in.
 *  3. Exposes a guard so callers know E2EE is not yet connected.
 *
 * Concrete implementations can extend or replace this class.
 */
import type { E2EEDownloadOptions, E2EEDownloadResult, E2EESendAudioOptions, E2EESendDocumentOptions, E2EESendImageOptions, E2EESendStickerOptions, E2EESendVideoOptions, E2EEUploadResult } from "../models/e2ee.js";
import type { E2EEClient } from "../e2ee/application/e2ee-client.js";
import type { MediaUploadConfig } from "../models/media.js";
export declare class E2EEService {
    private _connected;
    private e2eeClient?;
    private uploadConfig?;
    setProvider(client: E2EEClient, uploadConfig: MediaUploadConfig): void;
    get isConnected(): boolean;
    /** Called by an external E2EE provider when it establishes a connection. */
    markConnected(): void;
    /** Called when the E2EE connection drops. */
    markDisconnected(): void;
    ensureEnabled(): void;
    getClient(): E2EEClient;
    /** Send an E2EE image. Requires a concrete provider implementation. */
    sendImage(opts: E2EESendImageOptions): Promise<E2EEUploadResult>;
    /** Send an E2EE video. */
    sendVideo(opts: E2EESendVideoOptions): Promise<E2EEUploadResult>;
    /** Send an E2EE audio/voice message. */
    sendAudio(opts: E2EESendAudioOptions): Promise<E2EEUploadResult>;
    /** Send an E2EE document/file. */
    sendDocument(opts: E2EESendDocumentOptions): Promise<E2EEUploadResult>;
    /** Send an E2EE sticker. */
    sendSticker(opts: E2EESendStickerOptions): Promise<E2EEUploadResult>;
    /** Download E2EE media by decrypting it with the provided keys. */
    downloadMedia(opts: E2EEDownloadOptions): Promise<E2EEDownloadResult>;
}
//# sourceMappingURL=e2ee.service.d.ts.map