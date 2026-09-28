import * as https from "node:https";
import * as http from "node:http";
import { str, num } from "../utils/fca-utils.js";
export class MediaService {
    gateway;
    constructor(gateway) {
        this.gateway = gateway;
    }
    // Media send
    async sendImage(api, input) {
        return this.gateway.sendAttachmentMessage(api, {
            threadId: input.threadId,
            data: input.data,
            fileName: input.fileName,
            caption: input.caption,
            replyToMessageId: input.replyToMessageId,
        });
    }
    async sendVideo(api, input) {
        return this.gateway.sendAttachmentMessage(api, {
            threadId: input.threadId,
            data: input.data,
            fileName: input.fileName,
            caption: input.caption,
            replyToMessageId: input.replyToMessageId,
        });
    }
    async sendAudio(api, input) {
        return this.gateway.sendAttachmentMessage(api, {
            threadId: input.threadId,
            data: input.data,
            fileName: input.fileName,
            caption: input.caption,
            replyToMessageId: input.replyToMessageId,
        });
    }
    async sendFile(api, input) {
        return this.gateway.sendAttachmentMessage(api, {
            threadId: input.threadId,
            data: input.data,
            fileName: input.fileName,
            caption: input.caption,
            replyToMessageId: input.replyToMessageId,
        });
    }
    async sendSticker(api, input) {
        return this.gateway.sendStickerMessage(api, {
            threadId: input.threadId,
            stickerId: input.stickerId,
            replyToMessageId: input.replyToMessageId,
        });
    }
    // Media download
    /**
     * Downloads raw bytes from a Facebook CDN URL.
     * Uses Node's built-in https/http since fca-unofficial does not expose a
     * dedicated download API at the JS level (unlike the Go messagix client).
     */
    async downloadMedia(input) {
        return downloadUrl(input.url);
    }
    // Attachment normalisation helper (used by client controller)
    normalizeAttachment(item) {
        if (typeof item !== "object" || item === null) {
            return null;
        }
        const att = item;
        const type = typeof att.type === "string" ? att.type : "";
        if (!type)
            return null;
        const base = {
            url: str(att.url ?? att.previewUrl ?? att.largePreviewUrl),
            fileName: str(att.filename ?? att.name),
            mimeType: str(att.mimeType),
            fileSize: num(att.fileSize),
            mediaKey: str(att.mediaKey) || undefined,
            mediaSha256: str(att.mediaSha256) || undefined,
            mediaEncSha256: str(att.mediaEncSha256) || undefined,
            directPath: str(att.directPath) || undefined,
        };
        switch (type) {
            case "image":
            case "gif":
            case "photo":
                return {
                    ...base,
                    type,
                    width: num(att.width),
                    height: num(att.height),
                    previewUrl: str(att.thumbnailUrl ?? att.previewUrl),
                };
            case "video":
                return {
                    ...base,
                    type,
                    width: num(att.width),
                    height: num(att.height),
                    duration: num(att.duration ?? att.durationMs),
                    previewUrl: str(att.thumbnailUrl ?? att.previewUrl),
                };
            case "audio":
            case "voice":
                return {
                    ...base,
                    type,
                    duration: num(att.duration ?? att.durationMs),
                };
            case "sticker":
                return {
                    ...base,
                    type,
                    stickerID: num(att.stickerID),
                };
            case "location":
                return {
                    ...base,
                    type,
                    latitude: num(att.latitude),
                    longitude: num(att.longitude),
                };
            case "link":
                return {
                    ...base,
                    type,
                    description: str(att.description),
                    sourceText: str(att.source),
                    previewUrl: str(att.thumbnailUrl ?? att.previewUrl),
                };
            default:
                return {
                    ...base,
                    type: "file",
                };
        }
    }
    // Thread / group management (mirrors bridge-go media.go)
    async muteThread(api, input) {
        if (!api.muteThread) {
            throw new Error("muteThread not available in fca-unofficial");
        }
        await Promise.resolve(api.muteThread(input.threadId, input.muteSeconds));
    }
    async renameThread(api, input) {
        if (!api.setTitle) {
            throw new Error("setTitle not available in fca-unofficial");
        }
        await Promise.resolve(api.setTitle(input.newName, input.threadId));
    }
    async setGroupPhoto(api, input) {
        if (!api.changeGroupImage) {
            throw new Error("changeGroupImage not available in fca-unofficial");
        }
        // fca-unofficial accepts a Readable stream or Buffer for the image
        await Promise.resolve(api.changeGroupImage(input.data, input.threadId));
    }
    async deleteThread(api, input) {
        if (!api.deleteThread) {
            throw new Error("deleteThread not available in fca-unofficial");
        }
        await Promise.resolve(api.deleteThread(input.threadId));
    }
    // User / search
    async searchUsers(api, input) {
        if (!api.searchUsers) {
            throw new Error("searchUsers not available in fca-unofficial");
        }
        const raw = await Promise.resolve(api.searchUsers(input.query));
        if (!raw)
            return [];
        // fca-unofficial returns an array of {[id]: FriendInfo} objects
        const entries = Array.isArray(raw)
            ? raw.flatMap(item => Object.entries(item))
            : Object.entries(raw);
        return entries.map(([id, infoRaw]) => {
            const info = infoRaw;
            return {
                id,
                name: info.name ?? "",
                firstName: info.firstName,
                username: info.vanity,
                profilePictureUrl: info.thumbSrc,
                gender: info.gender,
            };
        });
    }
    async getUserInfo(api, input) {
        if (!api.getUserInfo) {
            throw new Error("getUserInfo not available in fca-unofficial");
        }
        const raw = await Promise.resolve(api.getUserInfo(input.userId));
        if (!raw)
            return null;
        const info = raw[input.userId];
        if (!info)
            return null;
        return {
            id: input.userId,
            name: info.name ?? "",
            firstName: info.firstName,
            username: info.vanity,
            profilePictureUrl: info.thumbSrc,
            gender: info.gender,
        };
    }
    async createThread(api, input) {
        // fca-unofficial createNewGroup with a single user creates a DM-like thread
        if (!api.createNewGroup) {
            // Fallback: treat the userId as the threadId (1:1 DM convention)
            return { id: input.userId, type: 1, name: "", lastActivityTimestampMs: Date.now() };
        }
        const result = await Promise.resolve(api.createNewGroup([input.userId], "", undefined));
        const threadId = str(result?.threadID ?? input.userId) || input.userId;
        return { id: threadId, type: 1, name: "", lastActivityTimestampMs: Date.now() };
    }
}
// Internal helpers
function downloadUrl(url) {
    return new Promise((resolve, reject) => {
        const mod = url.startsWith("https") ? https : http;
        mod.get(url, (res) => {
            const chunks = [];
            res.on("data", (chunk) => chunks.push(chunk));
            res.on("end", () => resolve(Buffer.concat(chunks)));
            res.on("error", reject);
        }).on("error", reject);
    });
}
//# sourceMappingURL=media.service.js.map