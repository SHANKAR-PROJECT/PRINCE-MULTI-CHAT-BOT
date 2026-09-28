/** Minimal protobuf writer - only what we need */
export class ProtoWriter {
    chunks = [];
    encodeVarint(value) {
        const bytes = [];
        let v = value >>> 0;
        while (v > 127) {
            bytes.push((v & 0x7f) | 0x80);
            v >>>= 7;
        }
        bytes.push(v);
        return Buffer.from(bytes);
    }
    fieldHeader(fieldNum, wireType) {
        return this.encodeVarint((fieldNum << 3) | wireType);
    }
    /** Wire type 0 (varint) but supports bigint */
    encodeVarintBigInt(value) {
        const bytes = [];
        let v = value;
        while (v > 127n) {
            bytes.push(Number((v & 0x7fn) | 0x80n));
            v >>= 7n;
        }
        bytes.push(Number(v));
        return Buffer.from(bytes);
    }
    /** Wire type 0 (varint) for uint64 fields */
    uint64_varint(fieldNum, value) {
        this.chunks.push(this.fieldHeader(fieldNum, 0));
        this.chunks.push(this.encodeVarintBigInt(value));
        return this;
    }
    /** Wire type 2 (length-delimited) - bytes, string, embedded message */
    bytes(fieldNum, data) {
        const d = Buffer.from(data);
        this.chunks.push(this.fieldHeader(fieldNum, 2));
        this.chunks.push(this.encodeVarint(d.length));
        this.chunks.push(d);
        return this;
    }
    string(fieldNum, value) {
        return this.bytes(fieldNum, Buffer.from(value, "utf8"));
    }
    /** Wire type 0 (varint) */
    varint(fieldNum, value) {
        this.chunks.push(this.fieldHeader(fieldNum, 0));
        this.chunks.push(this.encodeVarint(value));
        return this;
    }
    /** Wire type 0, bool */
    bool(fieldNum, value) {
        return this.varint(fieldNum, value ? 1 : 0);
    }
    /** Wire type 1 (64-bit fixed) - uint64 */
    uint64(fieldNum, value) {
        const buf = Buffer.alloc(8);
        buf.writeBigUInt64LE(value);
        this.chunks.push(this.fieldHeader(fieldNum, 1));
        this.chunks.push(buf);
        return this;
    }
    build() {
        return Buffer.concat(this.chunks);
    }
}
//# sourceMappingURL=proto-writer.js.map