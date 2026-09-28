import { EventEmitter } from "node:events";
export type DGWEndpointKind = "lightspeed" | "streamcontroller" | "realtime";
export type DGWEndpoints = Partial<Record<DGWEndpointKind, string>>;
export interface DGWConnectOptions {
    endpoints: DGWEndpoints;
    cookieHeader: string;
    userAgent: string;
    origin: string;
    referer?: string;
    acceptLanguage?: string;
    pingIntervalMs?: number;
    bootstrap?: {
        targets?: DGWEndpointKind[];
        streamId?: number;
        method?: string;
        docId?: string;
        routingHint?: string;
        body?: string;
        acceptAck?: string;
        referer?: string;
        dataTargets?: DGWEndpointKind[];
        dataPayload?: Buffer;
        dataRequiresAck?: boolean;
        dataAckId?: number;
    };
}
export declare class FacebookDGWSocket extends EventEmitter {
    private sockets;
    private pingTimer;
    connect(opts: DGWConnectOptions): Promise<void>;
    close(): void;
    sendDataFrame(target: DGWEndpointKind, streamId: number, payload: Buffer, requiresAck?: boolean, ackId?: number): void;
    private connectOne;
    private startPingLoop;
    private stopPingLoop;
    private handleIncomingFrame;
    private parseFrame;
    private buildAckFrame;
    private buildDataFrame;
    private buildOpenFrame;
    private tryParsePayload;
}
//# sourceMappingURL=dgw-socket.d.ts.map