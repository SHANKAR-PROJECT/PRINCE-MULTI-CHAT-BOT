import { EventEmitter } from "node:events";
import type { MessengerEvent } from "../models/domain.js";
import type { MediaService } from "../services/media.service.js";
import type { E2EEService } from "../services/e2ee.service.js";
export declare class EventMapper {
    private readonly eventBus;
    private readonly mediaService;
    private readonly e2eeService;
    constructor(eventBus: EventEmitter, mediaService: MediaService, e2eeService: E2EEService);
    emitMappedEvent(rawEvent: Record<string, unknown>): void;
    private normalizeE2EEKind;
    private isE2EEMessageKind;
    private normalizeE2EEChat;
    private isGroupJid;
    private canonicalMessengerDeviceJid;
    private parseMessengerJid;
    emit(event: MessengerEvent): void;
    private mapAttachments;
    private mapMentions;
}
//# sourceMappingURL=event-mapper.d.ts.map