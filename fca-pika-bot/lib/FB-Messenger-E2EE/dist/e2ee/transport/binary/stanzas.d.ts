export declare function buildUnifiedSessionId(nowMs?: number, serverOffsetMs?: number): string;
export declare function encodePresenceAvailable(passive?: string): Buffer;
export declare function encodePrimingNode(sessionId: string): Buffer;
export declare function encodeKeepAlive(id: string): Buffer;
export declare function encodeSetPassive(id: string, passive: boolean): Buffer;
export declare function encodeIQ(attrs: Record<string, string>, children?: any): Buffer;
export interface PreKeyNodeData {
    id: number;
    pubKey: Buffer;
    signature?: Buffer;
}
export declare function encodePreKeyUpload(registrationId: number, identityPub: Buffer, signedPreKey: PreKeyNodeData, preKeys: PreKeyNodeData[]): Buffer;
//# sourceMappingURL=stanzas.d.ts.map