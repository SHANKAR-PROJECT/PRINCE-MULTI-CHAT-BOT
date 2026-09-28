import type { MediaUploadConfig, MediaUploadResult, MmsTypeStr } from "../../models/media.js";
export type { MediaUploadConfig, MediaUploadResult, MmsTypeStr };
export declare function toMediaUploadToken(fileEncSHA256: Buffer): string;
/**
 * Callback to refresh media upload config (e.g., re-query media_conn).
 */
export type RefreshUploadConfigFn = () => Promise<MediaUploadConfig>;
export interface UploadMediaOptions {
    /** Optional callback to refresh auth config on 401. */
    refreshConfig?: RefreshUploadConfigFn;
    /** Max retry attempts after refresh (default 1). */
    maxRetries?: number;
}
/**
 * Upload encrypted media bytes to Facebook's upload CDN.
 * Supports retry on 401 by refreshing the upload config.
 */
export declare function uploadMedia(config: MediaUploadConfig, data: Buffer, fileEncSHA256: Buffer, mmsType: MmsTypeStr, options?: UploadMediaOptions): Promise<MediaUploadResult>;
//# sourceMappingURL=media-upload.d.ts.map