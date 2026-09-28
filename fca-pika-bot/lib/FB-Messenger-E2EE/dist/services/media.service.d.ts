import type { MinimalFCAApi } from "./facebook-gateway.service.js";
import type { Attachment, Thread, UserInfo } from "../models/domain.js";
import type { CreateThreadInput, DeleteThreadInput, DownloadMediaInput, GetUserInfoInput, MuteThreadInput, RenameThreadInput, SearchUsersInput, SendMediaInput, SendStickerInput, SetGroupPhotoInput } from "../models/messaging.js";
import { FacebookGatewayService } from "./facebook-gateway.service.js";
export declare class MediaService {
    private readonly gateway;
    constructor(gateway: FacebookGatewayService);
    sendImage(api: MinimalFCAApi, input: SendMediaInput): Promise<Record<string, unknown>>;
    sendVideo(api: MinimalFCAApi, input: SendMediaInput): Promise<Record<string, unknown>>;
    sendAudio(api: MinimalFCAApi, input: SendMediaInput): Promise<Record<string, unknown>>;
    sendFile(api: MinimalFCAApi, input: SendMediaInput): Promise<Record<string, unknown>>;
    sendSticker(api: MinimalFCAApi, input: SendStickerInput): Promise<Record<string, unknown>>;
    /**
     * Downloads raw bytes from a Facebook CDN URL.
     * Uses Node's built-in https/http since fca-unofficial does not expose a
     * dedicated download API at the JS level (unlike the Go messagix client).
     */
    downloadMedia(input: DownloadMediaInput): Promise<Buffer>;
    normalizeAttachment(item: unknown): Attachment | null;
    muteThread(api: MinimalFCAApi, input: MuteThreadInput): Promise<void>;
    renameThread(api: MinimalFCAApi, input: RenameThreadInput): Promise<void>;
    setGroupPhoto(api: MinimalFCAApi, input: SetGroupPhotoInput): Promise<void>;
    deleteThread(api: MinimalFCAApi, input: DeleteThreadInput): Promise<void>;
    searchUsers(api: MinimalFCAApi, input: SearchUsersInput): Promise<UserInfo[]>;
    getUserInfo(api: MinimalFCAApi, input: GetUserInfoInput): Promise<UserInfo | null>;
    createThread(api: MinimalFCAApi, input: CreateThreadInput): Promise<Thread>;
}
//# sourceMappingURL=media.service.d.ts.map