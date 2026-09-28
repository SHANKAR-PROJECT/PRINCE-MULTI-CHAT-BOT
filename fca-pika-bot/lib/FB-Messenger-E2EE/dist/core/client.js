import { TypedEventEmitter } from "../types/advanced-types.js";
import { ClientController } from "../controllers/client.controller.js";
import { FileSessionRepository } from "../repositories/session.repository.js";
import { AuthService } from "../services/auth.service.js";
import { E2EEService } from "../services/e2ee.service.js";
import { FacebookGatewayService } from "../services/facebook-gateway.service.js";
import { MediaService } from "../services/media.service.js";
import { ICDCService } from "../services/icdc.service.js";
/**
 * E2EE-only Messenger client facade.
 *
 * `fca-unofficial` is still used internally for app-state login and CAT/bootstrap
 * material that the E2EE transport currently requires, but plaintext/non-E2EE
 * messaging, thread management, polls, stickers, and history APIs are intentionally
 * not exposed here. Use `fca-unofficial` directly for those non-E2EE surfaces.
 */
export class FBClient {
    options;
    eventBus = new TypedEventEmitter();
    controller;
    constructor(options) {
        this.options = options;
        const sessionRepository = new FileSessionRepository();
        const authService = new AuthService(sessionRepository);
        const gateway = new FacebookGatewayService();
        const mediaService = new MediaService(gateway);
        const e2eeService = new E2EEService();
        const icdcService = new ICDCService("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36");
        this.controller = new ClientController(authService, gateway, mediaService, e2eeService, icdcService, this.eventBus);
    }
    onEvent(arg1, arg2) {
        if (typeof arg1 === "function") {
            this.eventBus.on("event", arg1);
        }
        else {
            this.eventBus.on(arg1, arg2);
        }
    }
    offEvent(arg1, arg2) {
        if (typeof arg1 === "function") {
            this.eventBus.off("event", arg1);
        }
        else {
            this.eventBus.off(arg1, arg2);
        }
    }
    /** Legacy helper for the catch-all wrapper event. */
    onAnyEvent(listener) {
        this.eventBus.on("event", listener);
    }
    // Lifecycle
    /**
     * Login with appState and prepare auth/CAT bootstrap state.
     * This does not start plaintext/non-E2EE MQTT listening.
     */
    async connect() {
        return this.controller.connect({
            appStatePath: this.options.appStatePath,
            appState: this.options.appState,
            platform: this.options.platform ?? "facebook",
        }, this.options.sessionStorePath, 
        // Thread pre-connected api through to the controller so it can bypass its own login
        this.options.api);
    }
    async disconnect() {
        await this.controller.disconnect();
    }
    // E2EE lifecycle
    async connectE2EE(opts) {
        await this.controller.connectE2EE(opts);
    }
    async sendNoiseKeepAlive() {
        await this.controller.sendNoiseKeepAlive();
    }
    // E2EE messaging
    async sendMessage(input) {
        return this.controller.sendMessage(input);
    }
    async sendReaction(input) {
        await this.controller.sendReaction(input);
    }
    async unsendMessage(messageId, threadId) {
        await this.controller.unsendMessage(messageId, threadId);
    }
    async sendTyping(input) {
        await this.controller.sendTyping(input);
    }
    // E2EE media send
    async sendImage(input) {
        return this.controller.sendImage(input);
    }
    async sendVideo(input) {
        return this.controller.sendVideo(input);
    }
    async sendAudio(input) {
        return this.controller.sendAudio(input);
    }
    async sendFile(input) {
        return this.controller.sendFile(input);
    }
}
//# sourceMappingURL=client.js.map