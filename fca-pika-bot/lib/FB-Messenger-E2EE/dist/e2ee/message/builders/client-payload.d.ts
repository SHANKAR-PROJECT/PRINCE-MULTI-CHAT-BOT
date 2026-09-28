export interface ClientPayloadOptions {
    username: bigint;
    deviceId: number;
    fbCat?: Buffer;
    fbUserAgent?: Buffer;
    fbAppID?: bigint;
    fbDeviceID?: Buffer;
    fbCatBase64?: string;
}
export declare function encodeClientPayload(opts: ClientPayloadOptions): Buffer;
//# sourceMappingURL=client-payload.d.ts.map