import { EventEmitter } from "node:events";
import type { MinimalFCAApi } from "../services/facebook-gateway.service.js";
import type { ConnectE2EEOptions } from "../models/client.js";
import type { SendMediaInput, SendMessageInput, SendReactionInput, TypingInput } from "../models/messaging.js";
import type { AuthConfig } from "../models/config.js";
import { AuthService } from "../services/auth.service.js";
import type { E2EEService } from "../services/e2ee.service.js";
import { FacebookGatewayService } from "../services/facebook-gateway.service.js";
import { MediaService } from "../services/media.service.js";
import { ICDCService } from "../services/icdc.service.js";
interface E2EESendMessageResult extends Record<string, unknown> {
    messageId: string;
    timestampMs: number;
}
export declare class ClientController {
    private readonly authService;
    private readonly gateway;
    private readonly mediaService;
    private readonly e2eeService;
    private readonly icdcService;
    private readonly eventBus;
    private api;
    private dgwSocket;
    private e2eeSocket;
    private activeDeviceStore;
    private e2eeConnected;
    private heartbeatInterval?;
    private userId;
    private readonly outgoingE2EECache;
    private e2eeUploadConfig;
    private readonly eventMapper;
    private readonly dgwHandler;
    private readonly e2eeHandler;
    private readonly retryManager;
    private readonly preKeyMaintenance;
    constructor(authService: AuthService, gateway: FacebookGatewayService, mediaService: MediaService, e2eeService: E2EEService, icdcService: ICDCService, eventBus: EventEmitter);
    connect(authConfig: AuthConfig, sessionStorePath: string | undefined, api: MinimalFCAApi): Promise<{
        userId: string;
    }>;
    disconnect(): Promise<void>;
    sendNoiseKeepAlive(): Promise<void>;
    connectE2EE(opts: ConnectE2EEOptions): Promise<void>;
    private dispatchPresence;
    private startHeartbeat;
    private stopHeartbeat;
    private cleanup;
    private connectDGWIfEnabled;
    private resolveDGWTargets;
    sendMessage(input: SendMessageInput): Promise<Record<string, unknown>>;
    sendE2EEText(threadId: string, text: string, replyToMessageId?: string): Promise<E2EESendMessageResult>;
    sendE2EEGroupText(groupJid: string, text: string, replyToMessageId?: string): Promise<E2EESendMessageResult>;
    private getSelfE2EEJid;
    private isE2EEThreadId;
    private assertE2EEReadyForThread;
    sendReaction(input: SendReactionInput): Promise<void>;
    sendE2EEReaction(input: SendReactionInput): Promise<void>;
    private sendE2EEDMReaction;
    private sendE2EEGroupReaction;
    private buildReactionMessageKeyOptions;
    private isE2EEGroupThread;
    unsendMessage(messageId: string, threadId?: string): Promise<void>;
    sendE2EEUnsend(threadId: string, targetMessageId: string): Promise<void>;
    private sendE2EEDMUnsend;
    private sendE2EEGroupUnsend;
    sendTyping(input: TypingInput): Promise<void>;
    sendE2EETyping(input: TypingInput): Promise<void>;
    private getE2EEMediaUploadConfig;
    private fetchMediaUploadConfigProactively;
    private isMediaUploadConfigExpired;
    sendE2EEImage(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendE2EEVideo(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendE2EEAudio(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendE2EEFile(input: SendMediaInput): Promise<Record<string, unknown>>;
    /**
     * Common E2EE media send for one-to-one Messenger chats.
     * Mirrors whatsmeow's V3 node shape: message type="media" and mediatype on
     * each encrypted participant payload so current Messenger clients render the
     * decrypted payload as image/video/audio/document instead of broken text.
     */
    private sendE2EEMediaDM;
    private getDefaultE2EEMediaMime;
    private withE2EEMediaDefaults;
    private getE2EENodeMediaType;
    sendImage(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendVideo(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendAudio(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendFile(input: SendMediaInput): Promise<Record<string, unknown>>;
    private requireApi;
}
export {};
//# sourceMappingURL=client.controller.d.ts.map