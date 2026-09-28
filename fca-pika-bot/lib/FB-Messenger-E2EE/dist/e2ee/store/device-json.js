export const DEVICE_STORE_SCHEMA_VERSION = 1;
export function parseDeviceJSON(json) {
    return migrateDeviceJSON(JSON.parse(json));
}
export function migrateDeviceJSON(data) {
    return {
        ...data,
        schema_version: data.schema_version ?? DEVICE_STORE_SCHEMA_VERSION,
        next_pre_key_id: data.next_pre_key_id ?? 1,
        identities: data.identities ?? {},
        sessions: data.sessions ?? {},
        pre_keys: data.pre_keys ?? {},
        sender_keys: data.sender_keys ?? {},
        signed_pre_keys: data.signed_pre_keys ?? {},
    };
}
export function decodeBase64(value) {
    return Buffer.from(value, "base64");
}
export function encodeBase64(value) {
    return Buffer.from(value).toString("base64");
}
export function mapFromBase64Record(record, keyFromString) {
    const out = new Map();
    for (const [key, value] of Object.entries(record ?? {})) {
        out.set(keyFromString(key), Buffer.from(value, "base64"));
    }
    return out;
}
export function base64RecordFromMap(map) {
    const out = {};
    for (const [key, value] of map) {
        out[String(key)] = encodeBase64(value);
    }
    return out;
}
//# sourceMappingURL=device-json.js.map