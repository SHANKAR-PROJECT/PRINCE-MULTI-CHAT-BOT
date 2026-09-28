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
export class E2EEService {
    _connected = false;
    e2eeClient;
    uploadConfig;
    setProvider(client, uploadConfig) {
        this.e2eeClient = client;
        this.uploadConfig = uploadConfig;
        this._connected = true;
    }
    get isConnected() {
        return this._connected;
    }
    /** Called by an external E2EE provider when it establishes a connection. */
    markConnected() {
        this._connected = true;
    }
    /** Called when the E2EE connection drops. */
    markDisconnected() {
        this._connected = false;
    }
    ensureEnabled() {
        if (!this._connected || !this.e2eeClient) {
            throw new Error("E2EE provider not connected");
        }
    }
    getClient() {
        this.ensureEnabled();
        return this.e2eeClient;
    }
    // Typed implementations wrapping E2EEClient
    /** Send an E2EE image. Requires a concrete provider implementation. */
    async sendImage(opts) {
        this.ensureEnabled();
        await this.e2eeClient.encryptAndUploadMedia(this.uploadConfig, opts.data, "image", opts.mimeType || "image/jpeg");
        // TODO: Send ConsumerApplication protobuf via Transport
        return {
            messageId: "mock-id",
            timestampMs: Date.now()
        };
    }
    /** Send an E2EE video. */
    async sendVideo(opts) {
        this.ensureEnabled();
        await this.e2eeClient.encryptAndUploadMedia(this.uploadConfig, opts.data, "video", opts.mimeType || "video/mp4");
        return { messageId: "mock-id", timestampMs: Date.now() };
    }
    /** Send an E2EE audio/voice message. */
    async sendAudio(opts) {
        this.ensureEnabled();
        await this.e2eeClient.encryptAndUploadMedia(this.uploadConfig, opts.data, "audio", opts.mimeType || "audio/ogg; codecs=opus");
        return { messageId: "mock-id", timestampMs: Date.now() };
    }
    /** Send an E2EE document/file. */
    async sendDocument(opts) {
        this.ensureEnabled();
        await this.e2eeClient.encryptAndUploadMedia(this.uploadConfig, opts.data, "document", opts.mimeType || "application/octet-stream");
        return { messageId: "mock-id", timestampMs: Date.now() };
    }
    /** Send an E2EE sticker. */
    async sendSticker(opts) {
        this.ensureEnabled();
        await this.e2eeClient.encryptAndUploadMedia(this.uploadConfig, opts.data, "image", opts.mimeType || "image/webp");
        return { messageId: "mock-id", timestampMs: Date.now() };
    }
    /** Download E2EE media by decrypting it with the provided keys. */
    async downloadMedia(opts) {
        this.ensureEnabled();
        // Fetch encrypted payload from CDN
        const resp = await fetch(opts.directPath);
        if (!resp.ok) {
            throw new Error(`Failed to fetch media from CDN: ${resp.status}`);
        }
        const encryptedData = Buffer.from(await resp.arrayBuffer());
        // Determine MediaTypeKey
        let type;
        switch (opts.mediaType) {
            case "image":
                type = "image";
                break;
            case "video":
                type = "video";
                break;
            case "audio":
                type = "audio";
                break;
            case "voice":
                type = "audio";
                break;
            case "document":
                type = "document";
                break;
            case "sticker":
                type = "image";
                break; // stickers use IMAGE crypto
            default:
                type = "document";
                break;
        }
        // Decrypt
        const mediaKey = Buffer.from(opts.mediaKey, "base64");
        const fileSHA256 = Buffer.from(opts.mediaSha256, "base64");
        const fileEncSHA256 = opts.mediaEncSha256 ? Buffer.from(opts.mediaEncSha256, "base64") : undefined;
        const decrypted = this.e2eeClient.decryptMedia({
            data: encryptedData,
            mediaKey,
            type: type,
            fileSHA256,
            fileEncSHA256
        });
        return {
            data: decrypted,
            mimeType: opts.mimeType || "application/octet-stream",
            fileSize: decrypted.length
        };
    }
}
//# sourceMappingURL=e2ee.service.js.map