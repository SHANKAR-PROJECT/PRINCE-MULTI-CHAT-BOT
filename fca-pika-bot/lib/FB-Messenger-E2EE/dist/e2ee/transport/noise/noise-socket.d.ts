import { EventEmitter } from "node:events";
export declare class FacebookE2EESocket extends EventEmitter {
    private ws;
    private noiseSocket;
    private url;
    private heartbeatInterval;
    private isConnected;
    constructor(endpoint: string);
    connect(noisePrivKey: Buffer, authPayload: Buffer): Promise<void>;
    private startHeartbeat;
    private stopHeartbeat;
    private startReading;
    sendFrame(data: Buffer): Promise<void>;
    close(): void;
}
//# sourceMappingURL=noise-socket.d.ts.map