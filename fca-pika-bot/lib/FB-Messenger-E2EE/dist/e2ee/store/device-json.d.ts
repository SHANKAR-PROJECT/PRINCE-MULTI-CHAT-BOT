import type { DeviceJSON } from "../../models/e2ee.js";
export declare const DEVICE_STORE_SCHEMA_VERSION = 1;
export declare function parseDeviceJSON(json: string): DeviceJSON;
export declare function migrateDeviceJSON(data: DeviceJSON): DeviceJSON;
export declare function decodeBase64(value: string): Buffer;
export declare function encodeBase64(value: Buffer | Uint8Array): string;
export declare function mapFromBase64Record<K extends string | number>(record: Record<string, string> | undefined, keyFromString: (key: string) => K): Map<K, Uint8Array>;
export declare function base64RecordFromMap<K extends string | number>(map: Map<K, Uint8Array>): Record<string, string>;
//# sourceMappingURL=device-json.d.ts.map