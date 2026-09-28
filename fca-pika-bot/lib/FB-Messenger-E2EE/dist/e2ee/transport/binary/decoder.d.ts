export interface Node {
    tag: string;
    attrs: Record<string, any>;
    content?: any;
}
export declare class BinaryDecoder {
    private data;
    private index;
    constructor(data: Buffer);
    readByte(): number;
    readInt8(): number;
    readInt16(): number;
    readInt20(): number;
    readInt32(): number;
    readListSize(tag: number): number;
    readString(tag: number): string;
    readRaw(len: number): Buffer;
    readPacked8(tag: number): string;
    unpackByte(tag: number, val: number): string;
    readNode(): Node;
    read(asString: boolean): any;
    readBytesOrString(len: number, asString: boolean): any;
}
export declare function unmarshal(data: Buffer): Node;
//# sourceMappingURL=decoder.d.ts.map