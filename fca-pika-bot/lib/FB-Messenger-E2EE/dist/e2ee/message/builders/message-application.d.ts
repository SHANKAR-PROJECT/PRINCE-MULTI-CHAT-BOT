/**
 * Wrap a ConsumerApplication payload into a MessageApplication.
 * Returns (messageApp bytes, frankingKey, frankingTag).
 */
export declare function encodeMessageApplication(consumerAppBytes: Buffer, replyTo?: {
    id: string;
    senderJid: string;
}): {
    messageApp: Buffer;
    frankingKey: Buffer;
    frankingTag: Buffer;
};
//# sourceMappingURL=message-application.d.ts.map