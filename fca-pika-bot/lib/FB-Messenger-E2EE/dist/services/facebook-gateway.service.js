import { Readable } from "node:stream";
import { logger } from "../utils/logger.js";
export class FacebookGatewayService {
    async sendMessage(api, threadId, text, replyToMessageId) {
        const response = await Promise.resolve(api.sendMessage(text, threadId, undefined, replyToMessageId));
        return (response ?? {});
    }
    async sendAttachmentMessage(api, input) {
        const stream = Readable.from(input.data);
        Object.assign(stream, { path: input.fileName });
        const payload = {
            body: input.caption ?? "",
            attachment: stream,
        };
        const response = await Promise.resolve(api.sendMessage(payload, input.threadId, undefined, input.replyToMessageId));
        return (response ?? {});
    }
    async sendReaction(api, messageId, reaction) {
        if (!api.setMessageReaction) {
            throw new Error("setMessageReaction is not available in fca-unofficial");
        }
        await Promise.resolve(api.setMessageReaction(reaction, messageId, undefined, true));
    }
    async unsendMessage(api, messageId) {
        if (!api.unsendMessage) {
            throw new Error("unsendMessage is not available in fca-unofficial");
        }
        await Promise.resolve(api.unsendMessage(messageId));
    }
    async sendTyping(api, threadId, isTyping) {
        if (!api.sendTypingIndicator) {
            throw new Error("sendTypingIndicator is not available in fca-unofficial");
        }
        await Promise.resolve(api.sendTypingIndicator(isTyping, threadId));
    }
    async markAsRead(api, threadId) {
        if (!api.markAsRead) {
            throw new Error("markAsRead is not available in fca-unofficial");
        }
        await Promise.resolve(api.markAsRead(threadId, true));
    }
    async sendStickerMessage(api, input) {
        const payload = { sticker: input.stickerId };
        const response = await Promise.resolve(api.sendMessage(payload, input.threadId, undefined, input.replyToMessageId));
        return (response ?? {});
    }
    stop(api) {
        api.stopListenMqtt?.();
    }
    /**
     * Fetch the Crypto Auth Token (CAT) required for E2EE connection.
     * This uses the MAWCatQuery GraphQL document.
     */
    async fetchCAT(api) {
        const fb_dtsg = api.fb_dtsg;
        const userId = api.getCurrentUserID?.();
        logger.debug("FacebookGatewayService", "Fetching CAT via GraphQL...");
        const resText = await api.httpPost("https://www.facebook.com/api/graphql/", {
            fb_dtsg,
            variables: "{}",
            doc_id: "23999698219677129",
            __user: userId,
            __a: "1",
            __jssesw: "1",
            server_timestamps: "true",
        });
        const cleanText = resText.replace("for (;;);", "").trim();
        let data;
        try {
            data = JSON.parse(cleanText);
        }
        catch (e) {
            logger.error("FacebookGatewayService", "Failed to parse CAT response:", resText);
            throw new Error("Failed to parse CAT response");
        }
        const cat = data?.data?.secure_message_over_wa_cat_query?.encrypted_serialized_cat;
        if (!cat) {
            logger.error("FacebookGatewayService", "CAT GraphQL response (no cat):", resText);
            throw new Error("Failed to extract CAT token from GraphQL response");
        }
        logger.debug("FacebookGatewayService", `CAT fetched successfully. Length: ${cat.length}, Prefix: ${cat.slice(0, 20)}...`);
        return cat;
    }
    /**
     * Fetch ICDC metadata for the user.
     */
    async fetchICDC(api, fbid, deviceId, fbCat) {
        if (typeof api.httpPost !== "function") {
            throw new Error("api.httpPost is required for ICDC fetch");
        }
        const resText = await api.httpPost("https://reg-e2ee.facebook.com/v2/fb_icdc_fetch", {
            fbid: fbid,
            fb_cat: fbCat.toString("utf8"), // Assuming it's the base64 string
            app_id: "256002347743983",
            device_id: deviceId,
        });
        if (!resText)
            throw new Error("Empty response from icdc_fetch");
        return JSON.parse(resText);
    }
    /**
     * Register the device for ICDC.
     */
    async registerICDC(api, fbid, deviceId, fbCat, payload) {
        if (typeof api.httpPost !== "function") {
            throw new Error("api.httpPost is required for ICDC register");
        }
        const fullPayload = {
            fbid: fbid,
            fb_cat: fbCat.toString("base64"),
            app_id: "256002347743983",
            device_id: deviceId,
            ...payload,
        };
        const appState = api.getAppState?.();
        const cookies = (appState || []).map(c => `${c.key}=${c.value}`).join("; ");
        const userAgent = "Facebook Messenger/441.1.0.32.115 (Android 13; 480dpi; 1080x2236; Xiaomi; 2210132G; cupid; qcom; en_US; 555627749)";
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(fullPayload)) {
            params.append(key, String(value));
        }
        logger.debug("FacebookGatewayService", "Sending ICDC registration via api.httpPost...");
        const resText = await api.httpPost("https://reg-e2ee.facebook.com/v2/fb_register_v2", fullPayload);
        logger.debug("FacebookGatewayService", "Raw Register Response:", resText);
        if (!resText)
            throw new Error("Empty response from icdc_register");
        return JSON.parse(resText);
    }
}
//# sourceMappingURL=facebook-gateway.service.js.map