/**
 * resend event handler — Pika-Bot
 *
 * Does two things:
 *   1. Caches every incoming message (text + attachments) keyed by messageID
 *      so we can look it up later when a message_unsend event fires.
 *   2. On message_unsend: if resend is enabled for the thread, reveals the
 *      deleted message (text and/or attachments) by sending it back.
 *
 * Resend enabled state is checked from in-memory cache first, then falls back
 * to the thread DB collection so the setting survives bot restarts.
 *
 * Author: Prince Malhotra
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { NamedUrlAttachment } from '@/engine/adapters/models/interfaces/api.interfaces.js';
import {
  cacheMessage,
  getCachedMessage,
  deleteCachedMessage,
  isResendEnabled,
  enableResend,
  type CachedAttachment,
} from '@/app/lib/resend-state.lib.js';

export const config: EventConfig = {
  name: 'resend',
  eventType: ['message', 'message_reply', 'message_unsend'],
  version: '1.2.0',
  author: 'Prince Malhotra',
  description:
    'Jab koi user apna message unsend kare to bot turant uska message reveal karta hai (resend ON threads mein).',
};

const SETTINGS_COLLECTION = 'settings';

/** Check in-memory first; if missing, load from DB and warm up in-memory cache. */
async function checkResendEnabled(
  sessionId: string,
  threadID: string,
  db: AppCtx['db'],
): Promise<boolean> {
  if (isResendEnabled(sessionId, threadID)) return true;
  // Fallback to DB — covers first message after bot restart
  try {
    const threadColl = db.threads.collection(threadID);
    if (await threadColl.isCollectionExist(SETTINGS_COLLECTION)) {
      const settings = await threadColl.getCollection(SETTINGS_COLLECTION);
      const stored = await settings.get('resend_enabled');
      if (stored === true) {
        enableResend(sessionId, threadID); // warm up in-memory cache
        return true;
      }
    }
  } catch { /* fail-open — treat as disabled on DB error */ }
  return false;
}

export const onEvent = async ({ chat, event, native, api, db }: AppCtx): Promise<void> => {
  const sessionId = native.sessionId ?? '';
  const eventType = (event['type'] as string | undefined) ?? '';

  // ── Step 1: Cache incoming messages (text + attachments) ──────────────────
  if (eventType === 'message' || eventType === 'message_reply') {
    const messageID = event['messageID'] as string | undefined;
    if (!messageID) return;

    const body = (event['body'] as string | undefined) ?? (event['message'] as string | undefined) ?? '';
    const senderID = (event['senderID'] as string | undefined) ?? '';
    const threadID = (event['threadID'] as string | undefined) ?? '';

    // Skip bot's own messages — no need to catch what the bot itself unsends
    try {
      const botID = await api.getBotID();
      if (senderID === botID) return;
    } catch { /* ignore — proceed to cache anyway */ }

    // Collect attachment URLs from FCA event
    const rawAttachments = (event['attachments'] as Array<Record<string, unknown>> | undefined) ?? [];
    const attachments: CachedAttachment[] = rawAttachments
      .filter((a) => typeof a?.url === 'string' && (a.url as string).length > 0)
      .map((a) => ({
        url: a.url as string,
        type: (a.type as string | undefined) ?? 'unknown',
      }));

    // Only cache if there is something to reveal (text or attachment)
    const hasText = body.trim().length > 0;
    const hasAttachments = attachments.length > 0;
    if (!hasText && !hasAttachments) return;

    // Resolve sender name for display
    const rawEventName =
      (event['senderName'] as string | undefined) ??
      (event['author'] as string | undefined);
    let senderName = rawEventName && rawEventName !== 'Unknown' ? rawEventName : 'Unknown';
    if (senderName === 'Unknown' && senderID) {
      try {
        const dbName = await api.getUserName(senderID);
        if (dbName && !dbName.startsWith('User ')) senderName = dbName;
      } catch { /* ignore — use Unknown */ }
    }

    cacheMessage(sessionId, messageID, { body, senderID, senderName, threadID, attachments });
    return;
  }

  // ── Step 2: Handle message_unsend ────────────────────────────────────────
  if (eventType === 'message_unsend') {
    const messageID = (event['messageID'] as string | undefined) ?? '';
    const threadID = (event['threadID'] as string | undefined) ?? '';
    const senderID = (event['senderID'] as string | undefined) ?? '';

    // Check in-memory first, fall back to DB (survives restarts)
    if (!(await checkResendEnabled(sessionId, threadID, db))) return;

    const cached = getCachedMessage(sessionId, messageID);

    // Message wasn't cached (sent before bot started, or no text/attachments) — skip silently
    if (!cached) return;

    // Clean up cache entry after revealing
    deleteCachedMessage(sessionId, messageID);

    // Resolve display name (live API → DB fallback → cached name)
    let displayName = cached.senderName;
    try {
      const infoMap = await api.getUserInfo([senderID]);
      const liveName = infoMap[senderID]?.name;
      if (liveName && !liveName.startsWith('User ')) displayName = liveName;
    } catch {
      try {
        const dbName = await api.getUserName(senderID);
        if (dbName && !dbName.startsWith('User ')) displayName = dbName;
      } catch { /* use cached name */ }
    }

    // Build the reveal message
    const hasText = cached.body.trim().length > 0;
    const attachmentUrls: NamedUrlAttachment[] = cached.attachments.map((a, i) => ({
      name: `attachment-${i + 1}.${(a.type ?? 'unknown').split('/').pop() ?? 'bin'}`,
      url: a.url,
    }));

    const bodyText =
      `🚨 Deleted Message Caught! 🚨\n` +
      `👤 ${displayName} ne message unsend kiya:\n` +
      (hasText ? `💬 "${cached.body}"` : `📎 ${attachmentUrls.length} attachment(s)`);

    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message: bodyText,
      attachment_url: attachmentUrls,
    });
  }
};
