export declare function decodeMessageTransport(buffer: Buffer): any;
export declare function decodeMessageApplication(buffer: Buffer): any;
export declare function decodeConsumerApplication(buffer: Buffer): any;
export declare function decodeArmadillo(buffer: Buffer): any;
export declare function decodeImageTransport(buffer: Buffer): any;
export declare function decodeVideoTransport(buffer: Buffer): any;
export declare function decodeAudioTransport(buffer: Buffer): any;
export declare function decodeDocumentTransport(buffer: Buffer): any;
export declare function decodeStickerTransport(buffer: Buffer): any;
export declare function encodeICDCIdentityList(data: {
    seq: number;
    timestamp: number;
    devices: Buffer[];
    signingDeviceIndex: number;
}): Buffer;
export declare function encodeSignedICDCIdentityList(data: {
    details: Buffer;
    signature: Buffer;
}): Buffer;
export declare function decodeICDCFetchResponse(buffer: Buffer): any;
//# sourceMappingURL=protobuf-codecs.d.ts.map