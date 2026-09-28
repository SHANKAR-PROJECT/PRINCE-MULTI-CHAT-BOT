/**
 * React-to-Unsend Event Handler
 *
 * When anyone reacts (any emoji) to a message sent by the bot, the bot
 * automatically unsends (deletes) that message.
 *
 * Logic:
 *   event.senderID  = who sent the original message  ← compare to botID
 *   event.userID    = who added the reaction
 *   event.reaction  = emoji string ("" = reaction removed, non-empty = added)
 *   event.messageID = the message that was reacted to → unsend this
 *
 * Only fires on reaction-added (reaction !== ""). Removing a reaction does
 * nothing so the message stays deleted; it was already unsent on the first react.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';

export const config: EventConfig = {
  name: 'react-unsend',
  eventType: ['message_reaction'],
  version: '1.0.0',
  author: 'Prince Malhotra',
  description: 'React to any bot message to make the bot unsend it.',
};

export const onEvent = async ({ event, bot, chat }: AppCtx): Promise<void> => {
  try {
    const messageID = event['messageID'] as string | undefined;
    const senderID = event['senderID'] as string | undefined;
    const reaction = event['reaction'] as string | undefined;

    // Only trigger on 👍🏻 thumbs-up react; ignore all other emojis and removals
    if (reaction !== '👍' && reaction !== '👍🏻') return;
    if (!messageID || !senderID) return;

    // Only unsend if the reacted-to message was sent by the bot
    const botID = await bot.getID().catch(() => null);
    if (!botID || senderID !== botID) return;

    await chat.unsendMessage(messageID).catch(() => {});
  } catch {
    // Never crash the event loop
  }
};
