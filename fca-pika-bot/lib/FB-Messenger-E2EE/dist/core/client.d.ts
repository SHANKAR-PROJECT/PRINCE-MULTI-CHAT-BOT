import type { MessengerEvent } from "../models/domain.js";
import type { SendMediaInput, SendMessageInput, SendReactionInput, TypingInput } from "../models/messaging.js";
import type { ClientOptions, MessengerEventMap, ConnectE2EEOptions } from "../models/client.js";
/**
 * E2EE-only Messenger client facade.
 *
 * `fca-unofficial` is still used internally for app-state login and CAT/bootstrap
 * material that the E2EE transport currently requires, but plaintext/non-E2EE
 * messaging, thread management, polls, stickers, and history APIs are intentionally
 * not exposed here. Use `fca-unofficial` directly for those non-E2EE surfaces.
 */
export declare class FBClient {
    private readonly options;
    private readonly eventBus;
    private readonly controller;
    constructor(options: ClientOptions);
    /** Listen for events. Supports catch-all or specific event types. */
    onEvent(listener: (event: MessengerEvent) => void): void;
    onEvent<K extends keyof MessengerEventMap>(event: K, listener: (data: MessengerEventMap[K]) => void): void;
    /** Stop listening for events. */
    offEvent(listener: (event: MessengerEvent) => void): void;
    offEvent<K extends keyof MessengerEventMap>(event: K, listener: (data: MessengerEventMap[K]) => void): void;
    /** Legacy helper for the catch-all wrapper event. */
    onAnyEvent(listener: (event: MessengerEvent) => void): void;
    /**
     * Login with appState and prepare auth/CAT bootstrap state.
     * This does not start plaintext/non-E2EE MQTT listening.
     */
    connect(): Promise<{
        userId: string;
    }>;
    disconnect(): Promise<void>;
    connectE2EE(opts: ConnectE2EEOptions): Promise<void>;
    sendNoiseKeepAlive(): Promise<void>;
    sendMessage(input: SendMessageInput): Promise<Record<string, unknown>>;
    sendReaction(input: SendReactionInput): Promise<void>;
    unsendMessage(messageId: string, threadId?: string): Promise<void>;
    sendTyping(input: TypingInput): Promise<void>;
    sendImage(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendVideo(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendAudio(input: SendMediaInput): Promise<Record<string, unknown>>;
    sendFile(input: SendMediaInput): Promise<Record<string, unknown>>;
}
//# sourceMappingURL=client.d.ts.map