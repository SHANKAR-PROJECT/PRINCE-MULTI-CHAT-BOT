/**
 * E2EE PreKey Manager - Layer 2 (Signal Protocol)
 *
 * Manages prekey generation and the IQ stanzas needed to:
 *   - Upload prekeys to the WhatsApp/Messenger server on registration
 *   - Fetch prekey bundles for recipients before establishing sessions
 *
 */
import { SignedPreKeyRecord, PreKeyBundle } from "@signalapp/libsignal-client";
import type { DeviceStore } from "../store/device-store.js";
import { type GeneratedPreKey, type PreKeyUploadPayload, type RawPreKeyBundle } from "../../models/e2ee.js";
export type { GeneratedPreKey, PreKeyUploadPayload, RawPreKeyBundle };
export declare const INITIAL_PREKEY_COUNT = 812;
export declare const WANTED_PREKEY_COUNT = 50;
export declare const MIN_PREKEY_COUNT = 5;
/** Generate `count` fresh one-time prekeys and store them in the DeviceStore. */
export declare function generatePreKeys(store: DeviceStore, count?: number): Promise<GeneratedPreKey[]>;
/** Generate or refresh the signed prekey and store it. */
export declare function generateSignedPreKey(store: DeviceStore): Promise<SignedPreKeyRecord>;
export declare function buildPreKeyUploadPayload(store: DeviceStore, preKeys: GeneratedPreKey[]): Promise<PreKeyUploadPayload>;
export declare function buildPreKeyBundle(raw: RawPreKeyBundle): PreKeyBundle;
//# sourceMappingURL=prekey-manager.d.ts.map