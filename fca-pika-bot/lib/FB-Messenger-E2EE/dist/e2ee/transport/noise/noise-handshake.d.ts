/**
 * E2EE Noise Handshake - Layer 1 (Transport)
 *
 * Implements Noise_XX_25519_AESGCM_SHA256 - the transport layer handshake
 * used by WhatsApp/Messenger before any Signal Protocol messages.
 *
 * Flow:
 *   1. Client -> Server: ClientHello { ephemeral: EphemeralPub }
 *   2. Server -> Client: ServerHello { ephemeral, static(enc), payload(enc=cert) }
 *   3. Client -> Server: ClientFinish { static(enc=NoiseKey.Pub), payload(enc=ClientPayload) }
 *   -> Both sides derive sendKey + recvKey for AES-256-GCM frame encryption
 */
import type { HandshakeResult, NoiseSocket, RawWebSocket } from "../../../models/e2ee.js";
export type { HandshakeResult, NoiseSocket, RawWebSocket };
export declare function generateX25519(): {
    priv: Buffer;
    pub: Buffer;
};
export declare function getX25519PublicKey(privKeyRaw: Buffer): Buffer;
export declare function x25519DH(privKeyRaw: Buffer, pubKeyRaw: Buffer): Buffer;
export declare const WA_CERT_PUB_KEY: Buffer<ArrayBuffer>;
export declare const WA_HEADER: Buffer<ArrayBuffer>;
/**
 * Perform the Noise XX handshake with the WhatsApp/Messenger server.
 *
 * @param ws         Raw WebSocket (caller handles connection)
 * @param noiseKeyPriv  32-byte Noise private key from DeviceStore
 * @param clientPayload Serialized ClientPayload protobuf (device identity)
 */
export declare function doHandshake(ws: RawWebSocket, noiseKeyPriv: Buffer, clientPayload: Buffer): Promise<HandshakeResult>;
//# sourceMappingURL=noise-handshake.d.ts.map