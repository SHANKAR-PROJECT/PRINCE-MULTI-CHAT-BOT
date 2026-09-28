import { randomUUID } from "node:crypto";
import { unmarshal, encodeNode, marshal as marshalBinary, buildUnifiedSessionId, encodeKeepAlive, encodePresenceAvailable, encodePrimingNode, encodeSetPassive, } from "../e2ee/transport/binary/wa-binary.js";
import { DeviceStore } from "../e2ee/store/device-store.js";
import { E2EEClient } from "../e2ee/application/e2ee-client.js";
import { FacebookE2EESocket } from "../e2ee/transport/noise/noise-socket.js";
import { FacebookDGWSocket } from "../e2ee/transport/dgw/dgw-socket.js";
import { encodeClientPayload } from "../e2ee/message/message-builder.js";
import { str, now } from "../utils/fca-utils.js";
import { inferMimeTypeFromFileName } from "../utils/mime.js";
import { logger } from "../utils/logger.js";
import { EventMapper } from "./event-mapper.js";
import { DGWHandler } from "./dgw-handler.js";
import { E2EEHandler } from "./e2ee-handler.js";
import { OutboundMessageCache } from "../e2ee/application/outbound-message-cache.js";
import { E2EERetryManager } from "../e2ee/application/retry-manager.js";
import { PreKeyMaintenance } from "../e2ee/application/prekey-maintenance.js";
import { buildParticipantListHash, normalizeDMThreadToJid, sameMessengerDevice, sameMessengerUser, toBareMessengerJid, uniqueJids, } from "../e2ee/application/fanout-planner.js";
const E2EE_EDIT_SENDER_REVOKE = "7";
export class ClientController {
    authService;
    gateway;
    mediaService;
    e2eeService;
    icdcService;
    eventBus;
    api = null;
    dgwSocket = null;
    e2eeSocket = null;
    activeDeviceStore = null;
    e2eeConnected = false;
    heartbeatInterval;
    userId = "";
    outgoingE2EECache = new OutboundMessageCache();
    e2eeUploadConfig = null;
    eventMapper;
    dgwHandler;
    e2eeHandler;
    retryManager;
    preKeyMaintenance;
    constructor(authService, gateway, mediaService, e2eeService, icdcService, eventBus) {
        this.authService = authService;
        this.gateway = gateway;
        this.mediaService = mediaService;
        this.e2eeService = e2eeService;
        this.icdcService = icdcService;
        this.eventBus = eventBus;
        this.eventMapper = new EventMapper(this.eventBus, this.mediaService, this.e2eeService);
        this.dgwHandler = new DGWHandler(this.eventMapper);
        this.e2eeHandler = new E2EEHandler(this.eventMapper, () => this.e2eeSocket, () => this.activeDeviceStore, node => this.retryManager.handleReceipt(node));
        this.retryManager = new E2EERetryManager({
            cache: this.outgoingE2EECache,
            getClient: () => this.e2eeService.getClient(),
            getSocket: () => this.e2eeSocket,
            getSelfJid: () => this.getSelfE2EEJid(),
            getPreKeyBundle: (jid) => this.e2eeHandler.getPreKeyBundle(jid),
        });
        this.preKeyMaintenance = new PreKeyMaintenance({
            getSocket: () => this.e2eeSocket,
            getStore: () => this.activeDeviceStore,
            getServerPreKeyCount: () => this.e2eeHandler.getServerPreKeyCount(),
            uploadPreKeys: (count) => this.e2eeHandler.uploadPreKeys(count),
        });
    }
    // Lifecycle
    // The library no longer performs its own login; the caller must supply a pre‑authenticated API instance.
    async connect(authConfig, sessionStorePath, api) {
        if (!api) {
            throw new Error("connect requires a pre‑connected API instance (ClientOptions.api)");
        }
        const sessionAppState = [];
        const userId = str(api.getCurrentUserID?.());
        const session = {
            userId,
            appState: sessionAppState,
            platform: authConfig.platform,
            updatedAt: now(),
        };
        if (sessionStorePath) {
            await this.authService.saveSession(sessionStorePath, session);
        }
        this.api = api;
        this.userId = userId;
        return { userId };
    }
    async disconnect() {
        this.cleanup();
        this.dgwSocket?.close();
        this.dgwSocket = null;
        this.e2eeSocket?.close();
        this.e2eeSocket = null;
        if (!this.api)
            return;
        this.gateway.stop(this.api);
        this.api = null;
    }
    // E2EE
    async sendNoiseKeepAlive() {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const id = (now() % 1000).toString();
        await this.e2eeSocket.sendFrame(encodeKeepAlive(id));
    }
    async connectE2EE(opts) {
        const { userId, deviceData, onUpdateDevice } = opts;
        this.userId = userId;
        // Consumer owns persistence — library never touches the filesystem.
        // fromData() and memoryOnly() both accept onUpdateDevice so every saveToFile()
        // call (new sessions, JID assignment, prekey rotation) is forwarded to the caller.
        let ds;
        if (deviceData !== undefined) {
            const json = typeof deviceData === "string" ? deviceData : JSON.stringify(deviceData);
            ds = await DeviceStore.fromData(json, onUpdateDevice);
        }
        else {
            ds = await DeviceStore.memoryOnly(onUpdateDevice);
        }
        this.activeDeviceStore = ds;
        const client = new E2EEClient(ds);
        this.e2eeUploadConfig = process.env.FB_E2EE_MEDIA_UPLOAD_AUTH
            ? {
                host: process.env.FB_E2EE_MEDIA_UPLOAD_HOST ?? "rupload.facebook.com",
                auth: process.env.FB_E2EE_MEDIA_UPLOAD_AUTH,
                fetchedAtMs: now(),
            }
            : null;
        this.e2eeService.setProvider(client, this.e2eeUploadConfig ?? {
            host: process.env.FB_E2EE_MEDIA_UPLOAD_HOST ?? "rupload.facebook.com",
            auth: "",
        });
        const endpoint = "wss://web-chat-e2ee.facebook.com/ws/chat?cid=client-" + now();
        const noiseSocket = new FacebookE2EESocket(endpoint);
        noiseSocket.on("connected", () => {
            this.eventMapper.emit({ type: "e2ee_connected", data: {} });
        });
        noiseSocket.on("disconnected", () => {
            this.cleanup();
            this.eventMapper.emit({ type: "disconnected", data: { isE2EE: true } });
        });
        noiseSocket.on("error", (err) => {
            this.eventMapper.emit({ type: "error", data: { message: err.message } });
        });
        logger.debug("ClientController", "Fetching CAT...");
        const fbCat = await this.gateway.fetchCAT(this.requireApi());
        if (!ds.jidDevice) {
            const api = this.requireApi();
            const appState = api.getAppState?.() || [];
            const cookieStr = appState.map((c) => `${c.key}=${c.value}`).join("; ");
            this.icdcService.setCookies(cookieStr);
            logger.info("ClientController", "Registering new device via ICDC...");
            const waDeviceId = await this.icdcService.register(userId, fbCat, "2220391788200892", ds);
            ds.jidDevice = waDeviceId;
            ds.jidUser = userId;
            ds.saveToFile();
        }
        const clientPayload = encodeClientPayload({
            username: BigInt(userId),
            deviceId: ds.jidDevice ?? 0,
            fbCatBase64: fbCat,
        });
        noiseSocket.on("frame", async (rawFrame) => {
            if (rawFrame.length === 0)
                return;
            try {
                const node = unmarshal(rawFrame);
                if (["receipt", "notification", "iq", "presence", "call", "chatstate"].includes(node.tag) && node.attrs.id) {
                    this.e2eeHandler.sendAck(node);
                }
                switch (node.tag) {
                    case "success":
                        this.e2eeConnected = true;
                        if (node.attrs.jid)
                            this.activeDeviceStore?.setJIDs(node.attrs.jid, node.attrs.jid);
                        // Send presence to start stream
                        await noiseSocket.sendFrame(encodePresenceAvailable("false"));
                        break;
                    case "iq":
                        this.e2eeHandler.handleIQ(node);
                        break;
                    case "presence":
                        this.dispatchPresence(node);
                        break;
                    case "receipt":
                        await this.e2eeHandler.handleReceipt(node);
                        break;
                    case "notification":
                        await this.e2eeHandler.handleNotification(node);
                        break;
                    case "message":
                    case "appdata":
                        await this.e2eeHandler.handleEncryptedMessage(node, userId, client);
                        break;
                    case "ib":
                        this.e2eeHandler.handleIB(node);
                        break;
                }
            }
            catch (err) {
                logger.error("E2EE", "Frame error:", err);
            }
        });
        await noiseSocket.connect(ds.noiseKeyPriv, clientPayload);
        this.e2eeSocket = noiseSocket;
        // Wait for success
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error("Handshake timeout")), 10000);
            const onFrame = (frame) => {
                const node = unmarshal(frame);
                if (node.tag === "success") {
                    noiseSocket.off("frame", onFrame);
                    clearTimeout(timeout);
                    resolve();
                }
                else if (node.tag === "failure") {
                    noiseSocket.off("frame", onFrame);
                    clearTimeout(timeout);
                    reject(new Error(`Login failure: ${node.attrs.reason}`));
                }
            };
            noiseSocket.on("frame", onFrame);
        });
        this.eventBus.emit("event", { type: "e2ee_connected", data: {} });
        // Initial sync nodes
        await noiseSocket.sendFrame(encodePrimingNode(buildUnifiedSessionId()));
        await noiseSocket.sendFrame(encodeSetPassive("active-stream", false));
        await this.preKeyMaintenance.sync("startup");
        this.preKeyMaintenance.start();
        // Proactively fetch media_conn config for media uploads
        this.fetchMediaUploadConfigProactively().catch((err) => {
            logger.warn("ClientController", "Proactive media_conn fetch failed (will retry on first media send):", err);
        });
        this.startHeartbeat();
        await this.connectDGWIfEnabled(userId);
    }
    dispatchPresence(node) {
        const userId = node.attrs.from?.split("@")[0];
        const type = node.attrs.type;
        this.eventMapper.emit({
            type: "presence",
            data: {
                userId,
                isOnline: type === "available",
                lastActiveTimestampMs: now(),
            },
        });
    }
    startHeartbeat() {
        this.stopHeartbeat();
        this.heartbeatInterval = setInterval(async () => {
            try {
                if (!this.e2eeSocket)
                    return;
                await this.sendNoiseKeepAlive();
            }
            catch (err) {
                logger.error("ClientController", "E2EE heartbeat failed:", err);
                this.eventMapper.emit({
                    type: "error",
                    data: { message: `E2EE heartbeat failed: ${err.message}` },
                });
            }
        }, 30000);
    }
    stopHeartbeat() {
        if (this.heartbeatInterval) {
            clearInterval(this.heartbeatInterval);
            this.heartbeatInterval = undefined;
        }
    }
    cleanup() {
        this.stopHeartbeat();
        this.preKeyMaintenance.stop();
        this.e2eeConnected = false;
    }
    async connectDGWIfEnabled(userId) {
        if (process.env.FB_DGW_ENABLE !== "1")
            return;
        const endpoints = {
            lightspeed: process.env.FB_DGW_URL_LIGHTSPEED,
            streamcontroller: process.env.FB_DGW_URL_STREAMCONTROLLER,
            realtime: process.env.FB_DGW_URL_REALTIME,
        };
        if (!Object.values(endpoints).some(Boolean))
            return;
        const api = this.requireApi();
        const appState = api.getAppState?.() || [];
        const cookieHeader = appState.map((c) => `${c.key}=${c.value}`).join("; ");
        const dgw = new FacebookDGWSocket();
        dgw.on("connected", () => this.eventMapper.emit({ type: "raw", data: { source: "dgw", type: "connected" } }));
        dgw.on("frame", (ev) => {
            this.eventMapper.emit({ type: "raw", data: { source: "dgw", userId, ...ev } });
            this.dgwHandler.handleDGWFrame({ ...ev, kind: ev.target });
        });
        dgw.on("error", (err) => this.eventMapper.emit({ type: "error", data: { message: err.message } }));
        const bootstrapTargets = this.resolveDGWTargets(process.env.FB_DGW_BOOTSTRAP_TARGETS, ["lightspeed"], endpoints);
        const dataTargets = this.resolveDGWTargets(process.env.FB_DGW_BOOTSTRAP_DATA_TARGETS, bootstrapTargets, endpoints);
        await dgw.connect({
            endpoints,
            cookieHeader,
            userAgent: process.env.FB_DGW_UA || "Mozilla/5.0",
            origin: process.env.FB_DGW_ORIGIN || "https://www.facebook.com",
            referer: process.env.FB_DGW_REFERER || "https://www.facebook.com/",
            acceptLanguage: process.env.FB_DGW_ACCEPT_LANGUAGE || "en-US,en;q=0.9",
            pingIntervalMs: Number(process.env.FB_DGW_PING_INTERVAL_MS ?? "15000"),
            bootstrap: {
                targets: bootstrapTargets,
                streamId: Number(process.env.FB_DGW_STREAM_ID ?? "1"),
                dataTargets,
                dataPayload: undefined,
            },
        });
        for (const target of dataTargets) {
            const url = endpoints[target];
            if (!url)
                continue;
            const deviceId = new URL(url).searchParams.get("x-dgw-deviceid") || "";
            const payload = this.dgwHandler.buildDGWBootstrapDataPayload(userId, deviceId);
            if (payload)
                dgw.sendDataFrame(target, Number(process.env.FB_DGW_STREAM_ID ?? "1"), payload, true, 0);
        }
        this.dgwSocket = dgw;
    }
    resolveDGWTargets(raw, fallback, endpoints) {
        const allowed = ["lightspeed", "streamcontroller", "realtime"];
        const base = (raw ?? "").split(",").map(s => s.trim()).filter((s) => allowed.includes(s));
        return (base.length > 0 ? base : fallback).filter(t => !!endpoints[t]);
    }
    // Messaging delegate methods
    async sendMessage(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendMessage");
        const isGroup = this.isE2EEGroupThread(input.threadId);
        return isGroup
            ? this.sendE2EEGroupText(input.threadId, input.text, input.replyToMessageId)
            : this.sendE2EEText(input.threadId, input.text, input.replyToMessageId);
    }
    async sendE2EEText(threadId, text, replyToMessageId) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        const toJid = normalizeDMThreadToJid(threadId);
        const messageId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const timestampMs = now();
        const result = await e2eeClient.buildDMTextFanoutPayloads({
            toJid,
            selfJid,
            text,
            isGroup: false,
            replyToId: replyToMessageId,
            replyToSenderJid: replyToMessageId ? toJid : undefined,
        });
        const participantNodes = [];
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList([toJid, toBareMessengerJid(selfJid)]));
        if (deviceJids.length === 0) {
            logger.warn("ClientController", `No E2EE devices discovered for ${toJid}; sending empty participant list`);
        }
        for (const deviceJid of deviceJids) {
            if (sameMessengerDevice(deviceJid, selfJid))
                continue;
            try {
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid)
                    ? result.selfDevicePayload
                    : result.devicePayload;
                const encrypted = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: encrypted.type }, encrypted.ciphertext),
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to encrypt DM fanout to ${deviceJid}:`, err);
            }
        }
        const msgNode = encodeNode("message", { to: toJid, type: "text", id: messageId }, [
            encodeNode("participants", {}, participantNodes),
            encodeNode("franking", {}, [
                encodeNode("franking_tag", {}, result.frankingTag),
            ]),
            encodeNode("trace", {}, [
                encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
            ]),
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "dm",
            chatJid: toJid,
            messageId,
            messageType: "text",
            messageApp: result.messageApp,
            frankingTag: result.frankingTag,
            createdAtMs: timestampMs,
        });
        logger.info("ClientController", `E2EE DM message sent to ${toJid} with ${participantNodes.length} devices`);
        return { messageId, timestampMs };
    }
    async sendE2EEGroupText(groupJid, text, replyToMessageId) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        // Fetch group participants
        logger.debug("ClientController", `Fetching participants for group: ${groupJid}`);
        const memberJids = await this.e2eeHandler.getGroupParticipants(groupJid);
        // Fetch device list for all members
        const deviceUsers = uniqueJids([...memberJids, toBareMessengerJid(selfJid)]);
        logger.debug("ClientController", `Fetching devices for ${deviceUsers.length} members`);
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList(deviceUsers))
            .filter((jid) => !sameMessengerDevice(jid, selfJid));
        const messageId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const timestampMs = now();
        // Encrypt the main group payload
        const result = await e2eeClient.encryptGroupText(groupJid, selfJid, text, messageId, replyToMessageId, undefined);
        // Distribute SKDM to all devices
        const participantNodes = [];
        for (const deviceJid of deviceJids) {
            try {
                // Establish session if missing
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid)
                    ? result.selfDevicePayload
                    : result.devicePayload;
                const skdmEnc = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: skdmEnc.type }, skdmEnc.ciphertext)
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to distribute SKDM to ${deviceJid}:`, err);
            }
        }
        const phash = buildParticipantListHash(deviceJids);
        const participantsNode = encodeNode("participants", {}, participantNodes);
        const frankingNode = encodeNode("franking", {}, [
            encodeNode("franking_tag", {}, result.frankingTag),
        ]);
        const traceNode = encodeNode("trace", {}, [
            encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
        ]);
        const skmsgNode = encodeNode("enc", { v: "3", type: "skmsg" }, result.groupCiphertext);
        const msgNode = encodeNode("message", { to: groupJid, type: "text", id: messageId, phash }, [
            participantsNode,
            frankingNode,
            traceNode,
            skmsgNode
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "group",
            chatJid: groupJid,
            messageId,
            messageType: "text",
            messageApp: result.messageApp,
            frankingTag: result.frankingTag,
            createdAtMs: timestampMs,
        });
        logger.info("ClientController", `E2EE Group message sent to ${groupJid} with ${participantNodes.length} devices`);
        return { messageId, timestampMs };
    }
    getSelfE2EEJid() {
        const device = this.activeDeviceStore?.jidDevice ?? 0;
        return `${this.userId}.${device}@msgr`;
    }
    isE2EEThreadId(threadId) {
        return /^\d+$/.test(threadId) || threadId.includes("@msgr") || threadId.includes("@g.us") || threadId.includes(".g.");
    }
    assertE2EEReadyForThread(threadId, operation) {
        if (!this.isE2EEThreadId(threadId)) {
            throw new Error(`${operation} is E2EE-only. Pass a Messenger E2EE user/group JID or numeric user ID, and use fca-unofficial directly for non-E2EE threads.`);
        }
        if (!this.e2eeConnected || !this.e2eeSocket) {
            throw new Error(`${operation} requires an active E2EE connection. Call connectE2EE() before using this E2EE-only API.`);
        }
    }
    async sendReaction(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendReaction");
        await this.sendE2EEReaction(input);
    }
    async sendE2EEReaction(input) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const chatJid = this.isE2EEGroupThread(input.threadId)
            ? input.threadId
            : normalizeDMThreadToJid(input.threadId);
        if (this.isE2EEGroupThread(chatJid)) {
            await this.sendE2EEGroupReaction(chatJid, input);
            return;
        }
        await this.sendE2EEDMReaction(chatJid, input);
    }
    async sendE2EEDMReaction(toJid, input) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        const reactionId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const keyOpts = this.buildReactionMessageKeyOptions(toJid, selfJid, input);
        const consumerApp = e2eeClient.buildReactionMessage(input.messageId, input.reaction, keyOpts);
        const { messageApp, frankingTag } = e2eeClient.buildMessageApplication(consumerApp);
        const devicePayload = e2eeClient.buildMessageTransport({ messageApp });
        const selfDevicePayload = e2eeClient.buildMessageTransport({
            messageApp,
            dsm: { destinationJid: toJid, phash: "" },
        });
        const participantNodes = [];
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList([toJid, toBareMessengerJid(selfJid)]));
        if (deviceJids.length === 0) {
            logger.warn("ClientController", `No E2EE devices discovered for ${toJid}; sending empty participant list`);
        }
        for (const deviceJid of deviceJids) {
            if (sameMessengerDevice(deviceJid, selfJid))
                continue;
            try {
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid) ? selfDevicePayload : devicePayload;
                const encrypted = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: encrypted.type, "decrypt-fail": "hide" }, encrypted.ciphertext),
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to encrypt E2EE reaction fanout to ${deviceJid}:`, err);
            }
        }
        const msgNode = encodeNode("message", { to: toJid, type: "reaction", id: reactionId }, [
            encodeNode("participants", {}, participantNodes),
            encodeNode("meta", { "decrypt-fail": "hide" }, undefined),
            encodeNode("franking", {}, [encodeNode("franking_tag", {}, frankingTag)]),
            encodeNode("trace", {}, [
                encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
            ]),
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "dm",
            chatJid: toJid,
            messageId: reactionId,
            messageType: "reaction",
            messageApp,
            frankingTag,
            createdAtMs: now(),
        });
        logger.info("ClientController", `E2EE reaction sent to ${toJid} for ${input.messageId}`);
    }
    async sendE2EEGroupReaction(groupJid, input) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        const reactionId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const keyOpts = this.buildReactionMessageKeyOptions(groupJid, selfJid, input);
        const consumerApp = e2eeClient.buildReactionMessage(input.messageId, input.reaction, keyOpts);
        const { messageApp, frankingTag } = e2eeClient.buildMessageApplication(consumerApp);
        const result = await e2eeClient.encryptGroupMessageApplication(groupJid, selfJid, messageApp, reactionId);
        logger.debug("ClientController", `Fetching participants for group reaction: ${groupJid}`);
        const memberJids = await this.e2eeHandler.getGroupParticipants(groupJid);
        const deviceUsers = uniqueJids([...memberJids, toBareMessengerJid(selfJid)]);
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList(deviceUsers))
            .filter((jid) => !sameMessengerDevice(jid, selfJid));
        const participantNodes = [];
        for (const deviceJid of deviceJids) {
            try {
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid) ? result.selfDevicePayload : result.devicePayload;
                const skdmEnc = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: skdmEnc.type, "decrypt-fail": "hide" }, skdmEnc.ciphertext),
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to distribute reaction SKDM to ${deviceJid}:`, err);
            }
        }
        const phash = buildParticipantListHash(deviceJids);
        const msgNode = encodeNode("message", { to: groupJid, type: "reaction", id: reactionId, phash }, [
            encodeNode("participants", {}, participantNodes),
            encodeNode("meta", { "decrypt-fail": "hide" }, undefined),
            encodeNode("franking", {}, [encodeNode("franking_tag", {}, frankingTag)]),
            encodeNode("trace", {}, [
                encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
            ]),
            encodeNode("enc", { v: "3", type: "skmsg" }, result.groupCiphertext),
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "group",
            chatJid: groupJid,
            messageId: reactionId,
            messageType: "reaction",
            messageApp,
            frankingTag,
            createdAtMs: now(),
        });
        logger.info("ClientController", `E2EE group reaction sent to ${groupJid} for ${input.messageId}`);
    }
    buildReactionMessageKeyOptions(chatJid, selfJid, input) {
        const targetSenderJid = input.senderJid ?? input.targetSenderJid;
        const key = {
            remoteJid: chatJid,
            fromMe: true,
        };
        if (targetSenderJid && !sameMessengerUser(targetSenderJid, selfJid)) {
            key.fromMe = false;
            if (this.isE2EEGroupThread(chatJid)) {
                key.participant = toBareMessengerJid(targetSenderJid);
            }
        }
        return key;
    }
    isE2EEGroupThread(threadId) {
        return threadId.includes("@g.us") || threadId.includes(".g.");
    }
    async unsendMessage(messageId, threadId) {
        const cached = this.outgoingE2EECache.get(messageId);
        const e2eeThreadId = threadId ?? cached?.chatJid;
        if (!e2eeThreadId) {
            throw new Error("unsendMessage is E2EE-only and requires threadId when the target message is not in the outbound cache.");
        }
        this.assertE2EEReadyForThread(e2eeThreadId, "unsendMessage");
        await this.sendE2EEUnsend(e2eeThreadId, messageId);
    }
    async sendE2EEUnsend(threadId, targetMessageId) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const chatJid = this.isE2EEGroupThread(threadId)
            ? threadId
            : normalizeDMThreadToJid(threadId);
        if (this.isE2EEGroupThread(chatJid)) {
            await this.sendE2EEGroupUnsend(chatJid, targetMessageId);
            return;
        }
        await this.sendE2EEDMUnsend(chatJid, targetMessageId);
    }
    async sendE2EEDMUnsend(toJid, targetMessageId) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        const revokeId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const consumerApp = e2eeClient.buildRevokeMessage(targetMessageId, { remoteJid: toJid, fromMe: true });
        const { messageApp, frankingTag } = e2eeClient.buildMessageApplication(consumerApp);
        const devicePayload = e2eeClient.buildMessageTransport({ messageApp });
        const selfDevicePayload = e2eeClient.buildMessageTransport({
            messageApp,
            dsm: { destinationJid: toJid, phash: "" },
        });
        const participantNodes = [];
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList([toJid, toBareMessengerJid(selfJid)]));
        if (deviceJids.length === 0) {
            logger.warn("ClientController", `No E2EE devices discovered for ${toJid}; sending empty participant list`);
        }
        for (const deviceJid of deviceJids) {
            if (sameMessengerDevice(deviceJid, selfJid))
                continue;
            try {
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid) ? selfDevicePayload : devicePayload;
                const encrypted = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: encrypted.type, "decrypt-fail": "hide" }, encrypted.ciphertext),
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to encrypt E2EE revoke fanout to ${deviceJid}:`, err);
            }
        }
        const timestampMs = now();
        const msgNode = encodeNode("message", { to: toJid, type: "text", id: revokeId, edit: E2EE_EDIT_SENDER_REVOKE }, [
            encodeNode("participants", {}, participantNodes),
            encodeNode("meta", { "decrypt-fail": "hide" }, undefined),
            encodeNode("franking", {}, [encodeNode("franking_tag", {}, frankingTag)]),
            encodeNode("trace", {}, [
                encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
            ]),
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "dm",
            chatJid: toJid,
            messageId: revokeId,
            messageType: "revoke",
            messageApp,
            frankingTag,
            createdAtMs: timestampMs,
        });
        logger.info("ClientController", `E2EE DM revoke sent to ${toJid} for ${targetMessageId}`);
    }
    async sendE2EEGroupUnsend(groupJid, targetMessageId) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        const revokeId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const consumerApp = e2eeClient.buildRevokeMessage(targetMessageId, { remoteJid: groupJid, fromMe: true });
        const { messageApp, frankingTag } = e2eeClient.buildMessageApplication(consumerApp);
        const result = await e2eeClient.encryptGroupMessageApplication(groupJid, selfJid, messageApp, revokeId);
        logger.debug("ClientController", `Fetching participants for group revoke: ${groupJid}`);
        const memberJids = await this.e2eeHandler.getGroupParticipants(groupJid);
        const deviceUsers = uniqueJids([...memberJids, toBareMessengerJid(selfJid)]);
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList(deviceUsers))
            .filter((jid) => !sameMessengerDevice(jid, selfJid));
        const participantNodes = [];
        for (const deviceJid of deviceJids) {
            try {
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid) ? result.selfDevicePayload : result.devicePayload;
                const skdmEnc = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: skdmEnc.type, "decrypt-fail": "hide" }, skdmEnc.ciphertext),
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to distribute revoke SKDM to ${deviceJid}:`, err);
            }
        }
        const timestampMs = now();
        const phash = buildParticipantListHash(deviceJids);
        const msgNode = encodeNode("message", { to: groupJid, type: "text", id: revokeId, phash, edit: E2EE_EDIT_SENDER_REVOKE }, [
            encodeNode("participants", {}, participantNodes),
            encodeNode("meta", { "decrypt-fail": "hide" }, undefined),
            encodeNode("franking", {}, [encodeNode("franking_tag", {}, frankingTag)]),
            encodeNode("trace", {}, [
                encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
            ]),
            encodeNode("enc", { v: "3", type: "skmsg" }, result.groupCiphertext),
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "group",
            chatJid: groupJid,
            messageId: revokeId,
            messageType: "revoke",
            messageApp,
            frankingTag,
            createdAtMs: timestampMs,
        });
        logger.info("ClientController", `E2EE group revoke sent to ${groupJid} for ${targetMessageId}`);
    }
    async sendTyping(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendTyping");
        await this.sendE2EETyping(input);
    }
    async sendE2EETyping(input) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        const chatJid = this.isE2EEGroupThread(input.threadId)
            ? input.threadId
            : normalizeDMThreadToJid(input.threadId);
        const state = input.isTyping ? "composing" : "paused";
        const node = encodeNode("chatstate", {
            from: toBareMessengerJid(this.getSelfE2EEJid()),
            to: chatJid,
        }, [encodeNode(state, {})]);
        await this.e2eeSocket.sendFrame(marshalBinary(node));
        logger.info("ClientController", `E2EE typing ${state} sent to ${chatJid}`);
    }
    // --- E2EE Media Upload Config ---
    async getE2EEMediaUploadConfig() {
        if (this.e2eeUploadConfig && !this.isMediaUploadConfigExpired(this.e2eeUploadConfig)) {
            return this.e2eeUploadConfig;
        }
        logger.info("ClientController", "Fetching E2EE media upload auth via media_conn...");
        this.e2eeUploadConfig = await this.e2eeHandler.getMediaUploadConfig();
        this.e2eeService.setProvider(this.e2eeService.getClient(), this.e2eeUploadConfig);
        return this.e2eeUploadConfig;
    }
    async fetchMediaUploadConfigProactively() {
        if (!this.e2eeConnected)
            return;
        try {
            const config = await this.e2eeHandler.getMediaUploadConfig();
            this.e2eeUploadConfig = config;
            this.e2eeService.setProvider(this.e2eeService.getClient(), config);
            logger.debug("ClientController", `Proactive media_conn fetched: host=${config.host}, auth=${config.auth ? `${config.auth.slice(0, 12)}...` : "(empty)"}`);
        }
        catch (err) {
            logger.warn("ClientController", "Proactive media_conn fetch failed (will retry on first media send):", err);
            throw err;
        }
    }
    isMediaUploadConfigExpired(config) {
        // Empty auth is always invalid - never cache it
        if (!config.auth)
            return true;
        const ttlSeconds = config.authTtl ?? config.ttl;
        if (!config.fetchedAtMs || !ttlSeconds)
            return false;
        const refreshSkewMs = 60_000;
        return now() >= config.fetchedAtMs + ttlSeconds * 1000 - refreshSkewMs;
    }
    async sendE2EEImage(input) {
        return this.sendE2EEMediaDM(input, "image", (fields) => (this.e2eeService.getClient().buildImageMessage({ ...fields, caption: input.caption })));
    }
    async sendE2EEVideo(input) {
        return this.sendE2EEMediaDM(input, "video", (fields) => (this.e2eeService.getClient().buildVideoMessage({ ...fields, caption: input.caption })));
    }
    async sendE2EEAudio(input) {
        return this.sendE2EEMediaDM(input, "audio", (fields) => (this.e2eeService.getClient().buildAudioMessage(fields)));
    }
    async sendE2EEFile(input) {
        return this.sendE2EEMediaDM(input, "document", (fields) => (this.e2eeService.getClient().buildDocumentMessage({ ...fields, fileName: input.fileName })));
    }
    /**
     * Common E2EE media send for one-to-one Messenger chats.
     * Mirrors whatsmeow's V3 node shape: message type="media" and mediatype on
     * each encrypted participant payload so current Messenger clients render the
     * decrypted payload as image/video/audio/document instead of broken text.
     */
    async sendE2EEMediaDM(input, mediaType, buildMessage) {
        if (!this.e2eeSocket)
            throw new Error("E2EE not connected");
        if (input.threadId.includes("@g.us") || input.threadId.includes(".g.")) {
            throw new Error(`E2EE group ${mediaType} send is not implemented yet`);
        }
        const e2eeClient = this.e2eeService.getClient();
        const selfJid = this.getSelfE2EEJid();
        const toJid = normalizeDMThreadToJid(input.threadId);
        const messageId = String(BigInt(Math.floor(Math.random() * 1e15)));
        const uploadConfig = await this.getE2EEMediaUploadConfig();
        const defaultMime = this.getDefaultE2EEMediaMime(mediaType);
        const mimeType = input.mimeType ?? inferMimeTypeFromFileName(input.fileName, defaultMime);
        const media = await e2eeClient.encryptAndUploadMedia(uploadConfig, input.data, mediaType, mimeType, async () => {
            logger.info("ClientController", "Media upload 401, refreshing media_conn config...");
            const refreshed = await this.e2eeHandler.getMediaUploadConfig();
            this.e2eeUploadConfig = refreshed;
            this.e2eeService.setProvider(this.e2eeService.getClient(), refreshed);
            return refreshed;
        });
        const mediaFields = this.withE2EEMediaDefaults(media.mediaFields, mediaType, input);
        const nodeMediaType = this.getE2EENodeMediaType(mediaType, mediaFields);
        const consumerApp = buildMessage(mediaFields);
        const { messageApp, frankingTag } = e2eeClient.buildMessageApplication(consumerApp, input.replyToMessageId ? { id: input.replyToMessageId, senderJid: toJid } : undefined);
        const devicePayload = e2eeClient.buildMessageTransport({ messageApp });
        const selfDevicePayload = e2eeClient.buildMessageTransport({
            messageApp,
            dsm: { destinationJid: toJid, phash: "" },
        });
        const participantNodes = [];
        const deviceJids = uniqueJids(await this.e2eeHandler.getDeviceList([toJid, toBareMessengerJid(selfJid)]));
        if (deviceJids.length === 0) {
            logger.warn("ClientController", `No E2EE devices discovered for ${toJid}; sending empty participant list`);
        }
        for (const deviceJid of deviceJids) {
            if (sameMessengerDevice(deviceJid, selfJid))
                continue;
            try {
                if (!(await e2eeClient.hasSession(deviceJid))) {
                    logger.info("ClientController", `Establishing new session with ${deviceJid}`);
                    const bundle = await this.e2eeHandler.getPreKeyBundle(deviceJid);
                    await e2eeClient.establishSession(deviceJid, bundle);
                }
                const payload = sameMessengerUser(deviceJid, selfJid)
                    ? selfDevicePayload
                    : devicePayload;
                const encrypted = await e2eeClient.encryptDevicePayload(deviceJid, selfJid, payload);
                participantNodes.push(encodeNode("to", { jid: deviceJid }, [
                    encodeNode("enc", { v: "3", type: encrypted.type, mediatype: nodeMediaType }, encrypted.ciphertext),
                ]));
            }
            catch (err) {
                logger.error("ClientController", `Failed to encrypt E2EE ${mediaType} fanout to ${deviceJid}:`, err);
            }
        }
        const msgNode = encodeNode("message", { to: toJid, type: "media", id: messageId }, [
            encodeNode("participants", {}, participantNodes),
            encodeNode("franking", {}, [
                encodeNode("franking_tag", {}, frankingTag),
            ]),
            encodeNode("trace", {}, [
                encodeNode("request_id", {}, Buffer.from(randomUUID().replace(/-/g, ""), "hex")),
            ]),
        ]);
        await this.e2eeSocket.sendFrame(marshalBinary(msgNode));
        this.outgoingE2EECache.remember({
            kind: "dm",
            chatJid: toJid,
            messageId,
            messageType: mediaType,
            messageApp,
            frankingTag,
            createdAtMs: now(),
        });
        logger.info("ClientController", `E2EE ${mediaType} sent to ${toJid} with ${participantNodes.length} devices`);
        return {
            messageId,
            timestampMs: now(),
            directPath: media.directPath,
            handle: media.handle,
            objectId: media.objectId,
        };
    }
    getDefaultE2EEMediaMime(mediaType) {
        switch (mediaType) {
            case "image":
                return "image/jpeg";
            case "video":
                return "video/mp4";
            case "audio":
                return "audio/ogg; codecs=opus";
            case "document":
                return "application/octet-stream";
        }
    }
    withE2EEMediaDefaults(fields, mediaType, input) {
        const mediaFields = { ...fields };
        if (mediaType === "image" || mediaType === "video") {
            mediaFields.width = input.width ?? fields.width ?? 400;
            mediaFields.height = input.height ?? fields.height ?? 400;
        }
        if (mediaType === "video") {
            mediaFields.seconds = input.seconds ?? input.duration ?? fields.seconds ?? 0;
        }
        if (mediaType === "audio") {
            mediaFields.seconds = input.seconds ?? input.duration ?? fields.seconds ?? 0;
            mediaFields.ptt = input.ptt ?? true;
        }
        if (mediaType === "document") {
            mediaFields.fileName = input.fileName;
        }
        return mediaFields;
    }
    getE2EENodeMediaType(mediaType, fields) {
        if (mediaType === "audio" && fields.ptt)
            return "ptt";
        return mediaType;
    }
    async sendImage(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendImage");
        return this.sendE2EEImage(input);
    }
    async sendVideo(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendVideo");
        return this.sendE2EEVideo(input);
    }
    async sendAudio(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendAudio");
        return this.sendE2EEAudio(input);
    }
    async sendFile(input) {
        this.assertE2EEReadyForThread(input.threadId, "sendFile");
        return this.sendE2EEFile(input);
    }
    requireApi() {
        if (!this.api)
            throw new Error("Client is not connected (no API instance available)");
        return this.api;
    }
}
//# sourceMappingURL=client.controller.js.map