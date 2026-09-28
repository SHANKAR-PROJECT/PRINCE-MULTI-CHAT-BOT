import type { MinimalFCAApi } from "./facebook-gateway.service.js";
import type { MessengerMessage, UserInfo } from "../models/domain.js";
import type { AddGroupMemberInput, ChangeAdminStatusInput, CreatePollInput, EditMessageInput, EditMessageResult, ForwardAttachmentInput, GetThreadHistoryInput, GetThreadListInput, RemoveGroupMemberInput, ThreadDetails } from "../models/thread.js";
import type { MediaService } from "./media.service.js";
export declare class ThreadService {
    private readonly mediaService;
    constructor(mediaService: MediaService);
    getThreadList(api: MinimalFCAApi, input: GetThreadListInput): Promise<ThreadDetails[]>;
    getThreadHistory(api: MinimalFCAApi, input: GetThreadHistoryInput): Promise<MessengerMessage[]>;
    forwardAttachment(api: MinimalFCAApi, input: ForwardAttachmentInput): Promise<void>;
    createPoll(api: MinimalFCAApi, input: CreatePollInput): Promise<void>;
    editMessage(api: MinimalFCAApi, input: EditMessageInput): Promise<EditMessageResult>;
    addGroupMember(api: MinimalFCAApi, input: AddGroupMemberInput): Promise<void>;
    removeGroupMember(api: MinimalFCAApi, input: RemoveGroupMemberInput): Promise<void>;
    changeAdminStatus(api: MinimalFCAApi, input: ChangeAdminStatusInput): Promise<void>;
    getFriendsList(api: MinimalFCAApi): Promise<UserInfo[]>;
    private mapThread;
    private mapHistoryMessage;
}
//# sourceMappingURL=thread.service.d.ts.map