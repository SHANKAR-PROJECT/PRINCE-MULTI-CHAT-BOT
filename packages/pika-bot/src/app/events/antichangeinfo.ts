/**
 * antichangeinfo.ts — Pika-Bot event handler
 *
 * Watches for group-info change events and reverts unauthorized changes.
 * Works in tandem with the antichangeinfo command which stores per-thread
 * protection settings in db.threads.collection(threadID) → 'antichangeinfo'.
 *
 * Protected events:
 *   log:thread-name    — group name changed
 *   log:thread-image   — group avatar changed
 *   log:user-nickname  — member nickname changed
 *
 * Revert logic:
 *   • If the author IS a bot admin → save the new value as the locked baseline.
 *   • If the author is NOT a bot admin (or unknown) → block + revert to saved value.
 *   • Bot's own actions are always ignored (prevents infinite revert loops).
 *
 * Avatar storage: base64 data URI ("data:image/jpeg;base64,...") — downloaded
 * immediately so Facebook CDN URL expiry never affects revert reliability.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import { getAciHandle, downloadAvatarToBase64 } from '@/app/commands/antichangeinfo.js';
import type { AciEntry } from '@/app/commands/antichangeinfo.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';
import { bufferToStream } from '@/engine/utils/streams.util.js';
import { upsertThread } from '@/engine/repos/threads.repo.js';

export const config: EventConfig = {
  name: 'antichangeinfo',
  eventType: ['log:thread-name', 'log:thread-image', 'log:user-nickname'],
  version: '1.1.0',
  author: 'Pika-Bot',
  description:
    'Reverts unauthorized group info changes (name / avatar / nickname)',
};

// ── Helpers ───────────────────────────────────────────────────────────────────

async function checkIsBotAdmin(
  native: AppCtx['native'],
  userID: string,
): Promise<boolean> {
  if (!userID) return false;
  try {
    const { userId, platform, sessionId } = native;
    if (!userId || !platform || !sessionId) return false;
    return isBotAdmin(userId, platform, sessionId, userID);
  } catch {
    return false;
  }
}

async function getAciEntry(
  db: AppCtx['db'],
  threadID: string,
  key: string,
): Promise<AciEntry | null> {
  try {
    const coll = db.threads.collection(threadID);
    if (!(await coll.isCollectionExist('antichangeinfo'))) return null;
    const handle = await coll.getCollection('antichangeinfo');
    return (await handle.get(key)) as AciEntry | null;
  } catch {
    return null;
  }
}

async function saveAciEntry(
  db: AppCtx['db'],
  threadID: string,
  key: string,
  entry: AciEntry,
): Promise<void> {
  try {
    const handle = await getAciHandle(db, threadID);
    await handle.set(key, entry);
  } catch {
    // Best-effort
  }
}

/**
 * Converts a stored avatar value back to something setGroupImage can consume.
 * - "data:image/...;base64,..."  → decode to Buffer → bufferToStream (no network)
 * - plain URL (legacy / fallback) → return string so setGroupImage downloads it
 * Returns null if value is missing or invalid.
 */
function avatarValueToSource(value: string): import('stream').Readable | string | null {
  if (!value) return null;
  if (value.startsWith('data:')) {
    const commaIdx = value.indexOf(',');
    if (commaIdx === -1) return null;
    const base64Data = value.slice(commaIdx + 1);
    // Extract extension from MIME type (e.g. "data:image/jpeg;base64,..." → "jpeg")
    const mime = value.slice(5, commaIdx).split(';')[0] ?? 'image/jpeg';
    const ext = mime.split('/')[1] ?? 'jpg';
    const buffer = Buffer.from(base64Data, 'base64');
    return bufferToStream(buffer, `avatar_revert_${Date.now()}.${ext}`);
  }
  // Legacy plain URL — still try it (works if URL hasn't expired)
  return value;
}

// ── Event handler ─────────────────────────────────────────────────────────────

export const onEvent = async ({
  event,
  chat,
  db,
  thread,
  bot,
  native,
}: AppCtx): Promise<void> => {
  try {
    const threadID = event['threadID'] as string;
    const logMessageType = event['logMessageType'] as string;
    // author may be empty string ('') for change_thread_image events from FCA —
    // treat empty as unknown (non-admin) so we still revert; skip bot-loop guard only.
    const author = (event['author'] as string) ?? '';
    const logMessageData = event['logMessageData'] as
      | Record<string, unknown>
      | undefined;

    if (!threadID) return;

    // Never revert the bot's own changes — would create an infinite loop.
    // Only check if we actually know who the author is.
    if (author) {
      const botID = await bot.getID().catch(() => null);
      if (botID && author === botID) return;
    }

    // If author is unknown (empty) we cannot confirm bot admin status → treat as non-admin.
    const authorIsBotAdmin = author
      ? await checkIsBotAdmin(native, author)
      : false;

    // ── log:thread-name ─────────────────────────────────────────────────────
    if (logMessageType === 'log:thread-name') {
      const newName = (logMessageData?.['name'] as string) ?? null;

      // Always persist the latest group name to DB regardless of ACI protection setting.
      // This fixes "Unknown group" for threads that change their name before the bot
      // processes any regular message (which would normally trigger the upsert in middleware).
      if (newName && threadID) {
        await upsertThread({
          id: threadID,
          platform: native.platform,
          name: newName,
          isGroup: true,
          adminIDs: [],
        }).catch(() => {});
      }

      const entry = await getAciEntry(db, threadID, 'name');
      if (!entry?.enabled) return;

      if (authorIsBotAdmin) {
        await saveAciEntry(db, threadID, 'name', { enabled: true, value: newName });
        return;
      }

      // Non-bot-admin → block and revert.
      // replyMessage is best-effort — do NOT let its failure (e.g. E2EE send errors)
      // prevent the critical setName revert from running.
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message:
          '🔒 Group name change **blocked**. Only bot admins can change the group name.',
      }).catch((err: unknown) => {
        console.error('[antichangeinfo] replyMessage (name) failed (non-fatal):', err);
      });
      if (entry.value) {
        await thread.setName(entry.value).catch((err: unknown) => {
          console.error('[antichangeinfo] setName revert failed:', err);
        });
      }
      return;
    }

    // ── log:thread-image ────────────────────────────────────────────────────
    if (logMessageType === 'log:thread-image') {
      const entry = await getAciEntry(db, threadID, 'avatar');
      if (!entry?.enabled) return;

      // FCA wraps the image: logMessageData = { image: { url, attachmentID, … } }
      const imageData = logMessageData?.['image'] as
        | Record<string, unknown>
        | null
        | undefined;
      const newUrl = (imageData?.['url'] as string) ?? null;

      if (authorIsBotAdmin) {
        // Admin changed avatar → download immediately and save as base64 baseline
        if (newUrl) {
          const base64 = await downloadAvatarToBase64(newUrl);
          if (base64) {
            await saveAciEntry(db, threadID, 'avatar', { enabled: true, value: base64 });
          }
        }
        return;
      }

      // Non-bot-admin → block and revert.
      // replyMessage is best-effort — wrap so its failure never blocks the revert.
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message:
          '🔒 Group avatar change **blocked**. Only bot admins can change the group avatar.',
      }).catch((err: unknown) => {
        console.error('[antichangeinfo] replyMessage (avatar) failed (non-fatal):', err);
      });

      const savedValue = entry.value ?? null;
      if (!savedValue) {
        // No baseline saved yet — warn and skip revert
        await chat.replyMessage({
          style: MessageStyle.MARKDOWN,
          message:
            '⚠️ No saved avatar baseline yet. A bot admin must set the avatar once to establish the locked version.',
        }).catch(() => null);
        return;
      }

      const source = avatarValueToSource(savedValue);
      if (!source) return;

      await thread.setImage(source).catch(async (err: unknown) => {
        console.error('[antichangeinfo] setImage revert failed:', err);
        await chat.replyMessage({
          style: MessageStyle.MARKDOWN,
          message:
            '⚠️ Could not restore the group avatar. Please run `!aci avt on` again to re-save the baseline.',
        }).catch(() => null);
      });
      return;
    }

    // ── log:user-nickname ───────────────────────────────────────────────────
    if (logMessageType === 'log:user-nickname') {
      const entry = await getAciEntry(db, threadID, 'nickname');
      if (!entry?.enabled) return;

      const participantId =
        (logMessageData?.['participant_id'] as string) ?? null;
      const newNickname =
        (logMessageData?.['nickname'] as string | null) ?? null;
      if (!participantId) return;

      const map: Record<string, string | null> =
        (entry.map as Record<string, string | null>) ?? {};

      if (authorIsBotAdmin) {
        map[participantId] = newNickname;
        await saveAciEntry(db, threadID, 'nickname', { enabled: true, map });
        return;
      }

      // Non-bot-admin → block and revert.
      // replyMessage is best-effort — wrap so its failure never blocks the revert.
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message:
          '🔒 Nickname change **blocked**. Only bot admins can change member nicknames.',
      }).catch((err: unknown) => {
        console.error('[antichangeinfo] replyMessage (nickname) failed (non-fatal):', err);
      });
      const savedNickname = map[participantId] ?? null;
      await thread
        .setNickname({ user_id: participantId, nickname: savedNickname ?? '' })
        .catch((err: unknown) => {
          console.error('[antichangeinfo] setNickname revert failed:', err);
        });
      return;
    }
  } catch (err) {
    console.error('[antichangeinfo] Event handler error:', err);
  }
};
