import type { MinimalFCAApi } from "./facebook-gateway.service.js";
import type { MarkReadInput, SendMessageInput, SendReactionInput, TypingInput } from "../models/messaging.js";
import { FacebookGatewayService } from "./facebook-gateway.service.js";
export declare class MessagingService {
    private readonly gateway;
    constructor(gateway: FacebookGatewayService);
    sendText(api: MinimalFCAApi, input: SendMessageInput): Promise<Record<string, unknown>>;
    react(api: MinimalFCAApi, input: SendReactionInput): Promise<void>;
    unsend(api: MinimalFCAApi, messageId: string): Promise<void>;
    sendTyping(api: MinimalFCAApi, input: TypingInput): Promise<void>;
    markAsRead(api: MinimalFCAApi, input: MarkReadInput): Promise<void>;
}
//# sourceMappingURL=messaging.service.d.ts.map