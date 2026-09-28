import { EventEmitter } from "node:events";
import { doHandshake } from "./noise-handshake.js";
import { unmarshal } from "../binary/wa-binary.js";
import { logger } from "../../../utils/logger.js";
export class FacebookE2EESocket extends EventEmitter {
    ws = null;
    noiseSocket = null;
    url;
    heartbeatInterval = null;
    isConnected = false;
    constructor(endpoint) {
        super();
        this.url = endpoint;
    }
    async connect(noisePrivKey, authPayload) {
        return new Promise((resolve, reject) => {
            try {
                const wsUrl = new URL(this.url);
                // Add chat specific query params if needed
                wsUrl.searchParams.set("cid", "client-" + Date.now());
                const UserAgentStr = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
                this.ws = new WebSocket(wsUrl.toString(), undefined, {
                    headers: {
                        "Origin": "https://www.facebook.com",
                        "User-Agent": UserAgentStr,
                    }
                });
                this.ws.binaryType = "arraybuffer";
                let handshakeResolved = false;
                let streamBuffer = [];
                let streamLen = 0;
                let waitingResolver = null;
                let waitingLen = 0;
                this.ws.addEventListener("message", (ev) => {
                    const frame = Buffer.from(ev.data);
                    streamBuffer.push(frame);
                    streamLen += frame.length;
                    if (waitingResolver && streamLen >= waitingLen) {
                        const res = waitingResolver;
                        const len = waitingLen;
                        waitingResolver = null;
                        waitingLen = 0;
                        res(readFromBuffer(len));
                    }
                });
                function readFromBuffer(len) {
                    let res = Buffer.alloc(len);
                    let offset = 0;
                    while (offset < len && streamBuffer.length > 0) {
                        const first = streamBuffer[0];
                        const remaining = len - offset;
                        if (first && first.length <= remaining) {
                            first.copy(res, offset);
                            offset += first.length;
                            streamBuffer.shift();
                        }
                        else if (first) {
                            first.copy(res, offset, 0, remaining);
                            streamBuffer[0] = first.subarray(remaining);
                            offset += remaining;
                        }
                        else {
                            break;
                        }
                    }
                    streamLen -= len;
                    return res;
                }
                const rawWs = {
                    send: (data) => {
                        if (this.ws?.readyState === WebSocket.OPEN) {
                            this.ws.send(data);
                        }
                    },
                    readRaw: (len) => {
                        const targetLen = len || 0;
                        if (targetLen === 0) {
                            if (streamLen > 0)
                                return Promise.resolve(readFromBuffer(streamLen));
                            return new Promise((resolve) => {
                                waitingLen = 1;
                                waitingResolver = () => resolve(readFromBuffer(streamLen));
                            });
                        }
                        if (streamLen >= targetLen) {
                            return Promise.resolve(readFromBuffer(targetLen));
                        }
                        if (this.ws?.readyState !== WebSocket.OPEN) {
                            return Promise.reject(new Error("WebSocket not open"));
                        }
                        return new Promise((resolve) => {
                            waitingLen = targetLen;
                            waitingResolver = resolve;
                        });
                    },
                    close: () => this.ws?.close(),
                };
                this.ws.addEventListener("close", () => {
                    this.isConnected = false;
                    this.stopHeartbeat();
                    if (waitingResolver) {
                        waitingResolver(null);
                        waitingResolver = null;
                    }
                    this.emit("disconnected");
                });
                this.ws.addEventListener("open", async () => {
                    try {
                        const { socket } = await doHandshake(rawWs, noisePrivKey, authPayload);
                        this.noiseSocket = socket;
                        handshakeResolved = true;
                        this.isConnected = true;
                        this.emit("connected");
                        resolve();
                        this.startReading();
                        this.startHeartbeat();
                    }
                    catch (err) {
                        reject(err);
                        this.ws?.close();
                    }
                });
                this.ws.addEventListener("error", (ev) => {
                    if (!handshakeResolved)
                        reject(new Error("WebSocket error"));
                    this.emit("error", ev);
                });
            }
            catch (err) {
                reject(err);
            }
        });
    }
    startHeartbeat() {
        this.stopHeartbeat();
        this.heartbeatInterval = setInterval(async () => {
            try {
                if (this.ws && this.ws.readyState === WebSocket.OPEN) {
                    logger.debug("NoiseSocket", "Sending Noise heartbeat (0,0,0)...");
                    this.ws.send(Buffer.from([0, 0, 0]));
                }
            }
            catch (err) {
                logger.error("FacebookE2EESocket", "Heartbeat failed:", err);
            }
        }, 15000);
    }
    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = null;
        }
    }
    async startReading() {
        if (!this.noiseSocket)
            return;
        try {
            while (this.isConnected && this.noiseSocket) {
                logger.debug("FacebookE2EESocket", "Waiting for frame...");
                const frame = await this.noiseSocket.readFrame();
                if (frame && frame.length > 0) {
                    try {
                        logger.debug("FacebookE2EESocket", `Unmarshaling frame (${frame.length} bytes)...`);
                        const node = unmarshal(frame);
                        logger.debug("FacebookE2EESocket", `Decrypted node: <${node.tag}>`, JSON.stringify(node.attrs, null, 2));
                        if (node.content) {
                            logger.debug("FacebookE2EESocket", `Node content type: ${Array.isArray(node.content) ? "Array[" + node.content.length + "]" : typeof node.content}`);
                        }
                    }
                    catch (e) {
                        logger.error("FacebookE2EESocket", `Received decrypted frame (${frame.length} bytes), but failed to unmarshal: ${e}`);
                        logger.debug("FacebookE2EESocket", `Frame hex: ${frame.toString("hex").slice(0, 100)}`);
                    }
                    this.emit("frame", frame);
                }
                else if (frame) {
                    // Heartbeat or empty frame from server
                    logger.debug("FacebookE2EESocket", "Received empty frame (heartbeat from server)");
                }
            }
        }
        catch (err) {
            if (!this.isConnected) {
                logger.debug("FacebookE2EESocket", "Read loop stopped after intentional socket close");
                return;
            }
            logger.error("FacebookE2EESocket", "Read loop stopped due to error:", err);
            this.isConnected = false;
            this.emit("error", err);
        }
    }
    async sendFrame(data) {
        if (!this.noiseSocket)
            throw new Error("Socket not connected");
        // Frame inspection is debug-only; file I/O belongs to the consumer, not the transport layer.
        try {
            const node = unmarshal(data);
            logger.debug("NoiseSocket", `Sending encrypted node: <${node.tag}>`, JSON.stringify(node.attrs, null, 2));
        }
        catch (e) {
            logger.debug("NoiseSocket", `Sending raw encrypted frame (${data.length} bytes)`);
        }
        await this.noiseSocket.sendFrame(data);
    }
    close() {
        this.isConnected = false;
        this.stopHeartbeat();
        this.noiseSocket?.close();
        this.ws?.close();
    }
}
//# sourceMappingURL=noise-socket.js.map