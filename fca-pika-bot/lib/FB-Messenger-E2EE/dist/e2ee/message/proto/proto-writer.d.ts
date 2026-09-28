/** Minimal protobuf writer - only what we need */
export declare class ProtoWriter {
    private chunks;
    private encodeVarint;
    private fieldHeader;
    /** Wire type 0 (varint) but supports bigint */
    private encodeVarintBigInt;
    /** Wire type 0 (varint) for uint64 fields */
    uint64_varint(fieldNum: number, value: bigint): this;
    /** Wire type 2 (length-delimited) - bytes, string, embedded message */
    bytes(fieldNum: number, data: Uint8Array): this;
    string(fieldNum: number, value: string): this;
    /** Wire type 0 (varint) */
    varint(fieldNum: number, value: number): this;
    /** Wire type 0, bool */
    bool(fieldNum: number, value: boolean): this;
    /** Wire type 1 (64-bit fixed) - uint64 */
    uint64(fieldNum: number, value: bigint): this;
    build(): Buffer;
}
//# sourceMappingURL=proto-writer.d.ts.map