import type { MediaFields } from "../../../models/e2ee.js";
export type { MediaFields };
export declare class MessageBuilder {
    private content?;
    private replyTo?;
    setReply(id: string, senderJid: string): this;
    getReply(): {
        id: string;
        senderJid: string;
    } | undefined;
    setText(text: string): this;
    setImage(media: MediaFields): this;
    setVideo(media: MediaFields): this;
    setAudio(media: MediaFields): this;
    setDocument(media: MediaFields): this;
    setSticker(media: MediaFields): this;
    setReaction(emoji: string, targetId: string): this;
    setEdit(text: string, targetId: string): this;
    setRevoke(targetId: string, fromMe: boolean): this;
    build(): Buffer;
}
/**
 * Encode a ConsumerApplication text message.
 * Field 1 = Payload { field 1 = Content { field 1 = MessageText { field 1 = text } } }
 */
export declare function encodeTextMessage(text: string): Buffer;
/** Encode a ConsumerApplication image message. */
export declare function encodeImageMessage(m: MediaFields): Buffer;
/** Encode a ConsumerApplication video message. */
export declare function encodeVideoMessage(m: MediaFields): Buffer;
/** Encode a ConsumerApplication audio/voice message. */
export declare function encodeAudioMessage(m: MediaFields): Buffer;
/** Encode a ConsumerApplication document message. */
export declare function encodeDocumentMessage(m: MediaFields): Buffer;
/** Encode a ConsumerApplication sticker message. */
export declare function encodeStickerMessage(m: MediaFields): Buffer;
export interface MessageKeyOptions {
    remoteJid?: string;
    fromMe?: boolean;
    participant?: string;
}
export interface ReactionMessageKeyOptions extends MessageKeyOptions {
    senderTimestampMs?: number;
}
/** Encode a reaction message. */
export declare function encodeReactionMessage(targetMessageId: string, emoji: string, keyOpts?: ReactionMessageKeyOptions): Buffer;
/** Encode a message edit. */
export declare function encodeEditMessage(targetMessageId: string, newText: string): Buffer;
/** Encode a revoke (unsend) message. */
export declare function encodeRevokeMessage(messageId: string, keyOptsOrFromMe?: MessageKeyOptions | boolean): Buffer;
//# sourceMappingURL=consumer-application.d.ts.map