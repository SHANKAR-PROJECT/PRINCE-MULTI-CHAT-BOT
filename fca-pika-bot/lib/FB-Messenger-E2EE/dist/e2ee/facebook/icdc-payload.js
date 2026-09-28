import { ProtoWriter } from "../message/message-builder.js";
export function encodeICDCIdentityList(opts) {
    const w = new ProtoWriter();
    w.varint(1, opts.seq);
    w.uint64_varint(2, BigInt(opts.timestamp));
    for (const device of opts.devices) {
        w.bytes(3, Buffer.from(device));
    }
    w.varint(4, opts.signingDeviceIndex);
    return w.build();
}
export function encodeSignedICDCIdentityList(opts) {
    const w = new ProtoWriter();
    w.bytes(1, opts.details);
    w.bytes(2, opts.signature);
    return w.build();
}
//# sourceMappingURL=icdc-payload.js.map