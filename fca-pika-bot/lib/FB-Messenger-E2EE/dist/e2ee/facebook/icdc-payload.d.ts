export interface ICDCIdentityListOptions {
    seq: number;
    timestamp: number;
    devices: Uint8Array[];
    signingDeviceIndex: number;
}
export declare function encodeICDCIdentityList(opts: ICDCIdentityListOptions): Buffer;
export interface SignedICDCIdentityListOptions {
    details: Buffer;
    signature: Buffer;
}
export declare function encodeSignedICDCIdentityList(opts: SignedICDCIdentityListOptions): Buffer;
//# sourceMappingURL=icdc-payload.d.ts.map