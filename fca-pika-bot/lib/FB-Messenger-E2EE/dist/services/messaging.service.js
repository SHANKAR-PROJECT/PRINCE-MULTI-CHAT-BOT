export class MessagingService {
    gateway;
    constructor(gateway) {
        this.gateway = gateway;
    }
    async sendText(api, input) {
        return this.gateway.sendMessage(api, input.threadId, input.text, input.replyToMessageId);
    }
    async react(api, input) {
        await this.gateway.sendReaction(api, input.messageId, input.reaction);
    }
    async unsend(api, messageId) {
        await this.gateway.unsendMessage(api, messageId);
    }
    async sendTyping(api, input) {
        await this.gateway.sendTyping(api, input.threadId, input.isTyping);
    }
    async markAsRead(api, input) {
        await this.gateway.markAsRead(api, input.threadId);
    }
}
//# sourceMappingURL=messaging.service.js.map