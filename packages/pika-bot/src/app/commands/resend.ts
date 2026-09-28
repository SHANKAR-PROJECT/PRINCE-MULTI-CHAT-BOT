/**
 * resend command — Pika-Bot
 *
 * Toggle the "resend" feature for the current thread.
 * When ON: if any user unsends a message in this thread,
 * the bot immediately reveals what was deleted.
 *
 * State is persisted to the thread DB collection so it survives bot restarts.
 *
 * Usage:
 *   .resend on   — enable resend in this thread
 *   .resend off  — disable resend in this thread
 *
 * Role: BOT_ADMIN
 * Author: Prince Malhotra
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import { enableResend, disableResend, isResendEnabled } from '@/app/lib/resend-state.lib.js';

export const config: CommandConfig = {
  name: 'resend',
  version: '1.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Agar koi user apna message unsend kare to bot turant uska deleted message reveal karta hai.',
  category: 'admin',
  usage: 'resend [on/off]',
  cooldown: 3,
  hasPrefix: true,
};

const SETTINGS_COLLECTION = 'settings';

export const onCommand = async ({ chat, event, args, native, db }: AppCtx): Promise<void> => {
  const sessionId = native.sessionId ?? '';
  const threadID = (event['threadID'] ?? '') as string;
  const action = (args[0] ?? '').toLowerCase();

  if (action !== 'on' && action !== 'off') {
    // Check DB-persisted state as source of truth for status display
    let currentEnabled = isResendEnabled(sessionId, threadID);
    if (!currentEnabled && threadID) {
      try {
        const threadColl = db.threads.collection(threadID);
        if (await threadColl.isCollectionExist(SETTINGS_COLLECTION)) {
          const settings = await threadColl.getCollection(SETTINGS_COLLECTION);
          const stored = await settings.get('resend_enabled');
          if (stored === true) {
            enableResend(sessionId, threadID);
            currentEnabled = true;
          }
        }
      } catch { /* ignore — show in-memory status as fallback */ }
    }

    const currentStatus = currentEnabled ? '🟢 ON' : '🔴 OFF';
    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message:
        `📋 Resend Status: ${currentStatus}\n\n` +
        `Usage:\n` +
        `• resend on  — enable karo\n` +
        `• resend off — disable karo\n\n` +
        `Jab ON hoga, koi bhi message unsend kare to bot turant reveal karega.`,
    });
    return;
  }

  if (action === 'on') {
    enableResend(sessionId, threadID);
    // Persist to DB so state survives bot restarts
    if (threadID) {
      try {
        const threadColl = db.threads.collection(threadID);
        if (!(await threadColl.isCollectionExist(SETTINGS_COLLECTION))) {
          await threadColl.createCollection(SETTINGS_COLLECTION);
        }
        const settings = await threadColl.getCollection(SETTINGS_COLLECTION);
        await settings.set('resend_enabled', true);
      } catch (err) {
        console.error('[resend] Failed to persist state to DB:', err);
      }
    }
    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message:
        '🟢 Resend ON ho gaya!\n' +
        'Ab agar koi bhi is thread mein message unsend karega, bot turant uska message reveal karega. 👀',
    });
  } else {
    disableResend(sessionId, threadID);
    // Remove from DB so state survives bot restarts
    if (threadID) {
      try {
        const threadColl = db.threads.collection(threadID);
        if (await threadColl.isCollectionExist(SETTINGS_COLLECTION)) {
          const settings = await threadColl.getCollection(SETTINGS_COLLECTION);
          await settings.set('resend_enabled', false);
        }
      } catch (err) {
        console.error('[resend] Failed to persist state to DB:', err);
      }
    }
    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message: '🔴 Resend OFF ho gaya. Ab deleted messages reveal nahi honge.',
    });
  }
};
