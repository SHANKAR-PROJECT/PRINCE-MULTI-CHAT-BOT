import { Buffer } from "node:buffer";
export interface MinimalFCAApi {
    getCurrentUserID?: () => string;
    setOptions?: (options: Record<string, unknown>) => void;
    sendMessage: (message: string | Record<string, unknown>, threadID: string, callback?: unknown, replyToMessage?: string) => Promise<Record<string, unknown>> | void;
    setMessageReaction?: (reaction: string, messageID: string, callback?: unknown, forceCustomReaction?: boolean) => Promise<void> | void;
    unsendMessage?: (messageID: string, callback?: unknown) => Promise<void> | void;
    sendTypingIndicator?: (isTyping: boolean, threadID: string, callback?: unknown) => Promise<void> | void;
    markAsRead?: (threadID: string, read?: boolean, callback?: unknown) => Promise<void> | void;
    stopListenMqtt?: () => void;
    httpPost?: (url: string, form: Record<string, unknown>) => Promise<string>;
    fb_dtsg?: string;
}
export declare class FacebookGatewayService {
    sendMessage(api: MinimalFCAApi, threadId: string, text: string, replyToMessageId?: string): Promise<Record<string, unknown>>;
    sendAttachmentMessage(api: MinimalFCAApi, input: {
        threadId: string;
        data: Buffer;
        fileName: string;
        caption?: string;
        replyToMessageId?: string;
    }): Promise<Record<string, unknown>>;
    sendReaction(api: MinimalFCAApi, messageId: string, reaction: string): Promise<void>;
    unsendMessage(api: MinimalFCAApi, messageId: string): Promise<void>;
    sendTyping(api: MinimalFCAApi, threadId: string, isTyping: boolean): Promise<void>;
    markAsRead(api: MinimalFCAApi, threadId: string): Promise<void>;
    sendStickerMessage(api: MinimalFCAApi, input: {
        threadId: string;
        stickerId: number;
        replyToMessageId?: string;
    }): Promise<Record<string, unknown>>;
    stop(api: MinimalFCAApi): void;
    /**
     * Fetch the Crypto Auth Token (CAT) required for E2EE connection.
     * This uses the MAWCatQuery GraphQL document.
     */
    fetchCAT(api: MinimalFCAApi): Promise<string>;
    /**
     * Fetch ICDC metadata for the user.
     */
    fetchICDC(api: MinimalFCAApi, fbid: string, deviceId: string, fbCat: Buffer): Promise<any>;
    /**
     * Register the device for ICDC.
     */
    registerICDC(api: MinimalFCAApi, fbid: string, deviceId: string, fbCat: Buffer, payload: any): Promise<any>;
}
//# sourceMappingURL=facebook-gateway.service.d.ts.map