import type { EventMapper } from "./event-mapper.js";
export declare class DGWHandler {
    private readonly eventMapper;
    private readonly seenDGWMessageIds;
    constructor(eventMapper: EventMapper);
    handleDGWFrame(frame: Record<string, unknown>): void;
    buildDGWBootstrapDataPayload(userId: string, deviceId: string): Buffer | undefined;
    unwrapDGWPayloadRoot(payloadJson: unknown): any | null;
    private collectDGWStoredProcedures;
    private decodeDGWStepValue;
    private normalizeDGWStoredProcedureMessage;
}
//# sourceMappingURL=dgw-handler.d.ts.map