/**
 * /sendnoti — Session-Wide Group Broadcast with Image Support + 2-Way Feedback
 *
 * Sends a notification message to every group thread the bot session has
 * encountered. Admin ka naam automatically notification mein add hota hai.
 *
 * ── Features ─────────────────────────────────────────────────────────────────
 * 1. Image reply support  — agar admin kisi image par reply kar ke command de,
 *    to woh image broadcast ke saath jaegi.
 * 2. Admin name branding  — notification mein "From: <AdminName>" dikhega.
 * 3. Two-way feedback     — group members jo notification par reply karein unka
 *    message admin ke original thread mein forward hoga. Admin bhi wapas reply
 *    kar sakta hai aur woh message group mein jaega.
 *
 * ── Two-step thread resolution ───────────────────────────────────────────────
 *   1. bot_threads_session  — scoped to (userId, platformId, sessionId).
 *   2. bot_threads          — shared cross-session source, isGroup=true filter.
 *
 * ── Feedback storage (db.bot → 'sendnoti_inbox') ────────────────────────────
 *   Each sent message ID is mapped to the origin thread so that when a group
 *   member replies, the bot can forward the reply back to the admin.
 *   Schema: { [sentMsgId]: { originThreadId, senderName, threadName, ts } }
 *   Max entries capped at MAX_INBOX_SIZE to prevent unbounded growth.
 *
 * ── Rate limiting ─────────────────────────────────────────────────────────────
 * 500ms pause between sends prevents platform rate-limit violations.
 *
 * Access: BOT_ADMIN only.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { OptionType } from '@/engine/modules/command/command-option.constants.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

// ── Constants ─────────────────────────────────────────────────────────────────

const COLLECTION_NAME = 'sendnoti_inbox';

/** Maximum number of message→thread mappings kept in db.bot.
 *  Oldest entries are pruned when this limit is exceeded. */
const MAX_INBOX_SIZE = 300;

/** Platform rate-limit pause between sends (ms). */
const SEND_DELAY_MS = 500;

// ── Types ─────────────────────────────────────────────────────────────────────

interface InboxEntry {
  originThreadId: string;
  adminName: string;
  threadName: string;
  ts: number;
}

interface RawAttachment {
  type?: string;
  url?: string;
  playableUrl?: string;
  previewUrl?: string;
  filename?: string;
  name?: string;
}

interface MediaItem {
  name: string;
  url: string;
}

// ── Config ────────────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'sendnoti',
  aliases: ['broadcast'] as string[],
  version: '2.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Broadcast a notification (with optional image) to all group threads. Group members can reply back to the admin.',
  category: 'Bot Admin',
  usage: [
    '<message>                    — broadcast text to all groups',
    '(reply to image) <message>   — broadcast with the replied image attached',
  ],
  cooldown: 10,
  hasPrefix: true,
  platform: [
    Platforms.Discord,
    Platforms.Telegram,
    Platforms.FacebookMessenger,
  ],
  options: [
    {
      type: OptionType.string,
      name: 'message',
      description: 'Notification text to broadcast',
      required: true,
    },
  ],
};

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Lazily creates and returns the sendnoti_inbox collection in db.bot.
 */
async function getInboxHandle(db: AppCtx['db']) {
  if (!(await db.bot.isCollectionExist(COLLECTION_NAME))) {
    await db.bot.createCollection(COLLECTION_NAME);
  }
  return db.bot.getCollection(COLLECTION_NAME);
}

/**
 * Extracts ALL usable media items (images, gifs, videos, stickers) from a raw
 * attachment list. Returns every attachment with a resolvable URL so the full
 * media set of the replied message is broadcast — not just the first one.
 */
function extractAllMediaAttachments(attachments: RawAttachment[]): MediaItem[] {
  const items: MediaItem[] = [];

  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i]!;
    const type = (att.type ?? '').toLowerCase();

    // Best URL: prefer the direct/playable source over a preview thumbnail
    const url = att.playableUrl ?? att.url ?? att.previewUrl;
    if (!url) continue;

    // Determine a sensible filename + confirm it is a media type we support
    let filename: string;

    if (type === 'photo' || type === 'image' || /\.(jpe?g|png|webp|bmp)/i.test(url)) {
      filename = att.filename ?? att.name ?? `image_${i + 1}.jpg`;
    } else if (type === 'animated_image' || type === 'gif' || /\.gif/i.test(url)) {
      filename = att.filename ?? att.name ?? `animation_${i + 1}.gif`;
    } else if (type === 'video' || /\.(mp4|mov|webm|avi)/i.test(url)) {
      filename = att.filename ?? att.name ?? `video_${i + 1}.mp4`;
    } else if (type === 'sticker' || /\.png/i.test(url)) {
      filename = att.filename ?? att.name ?? `sticker_${i + 1}.png`;
    } else if (url.match(/\.(jpe?g|png|gif|webp|bmp|mp4|mov|webm)/i)) {
      // Extension-only fallback — unknown type but recognisable extension
      filename = att.filename ?? att.name ?? `media_${i + 1}`;
    } else {
      // Not a recognisable media attachment — skip
      continue;
    }

    items.push({ name: filename, url });
  }

  return items;
}

/**
 * Stores a sent-message-ID → inbox entry mapping in db.bot.
 * Prunes the oldest entry when MAX_INBOX_SIZE is reached.
 */
async function storeInboxEntry(
  db: AppCtx['db'],
  msgId: string,
  entry: InboxEntry,
): Promise<void> {
  try {
    const handle = await getInboxHandle(db);
    const existing = await handle.keys();

    // Prune oldest when at capacity (keys are stored by insertion; sort by ts)
    if (existing.length >= MAX_INBOX_SIZE) {
      const all = await handle.getAll();
      const sorted = Object.entries(all).sort(
        ([, a], [, b]) =>
          ((a as InboxEntry).ts ?? 0) - ((b as InboxEntry).ts ?? 0),
      );
      const toDelete = sorted.slice(0, existing.length - MAX_INBOX_SIZE + 1);
      for (const [key] of toDelete) {
        await handle.delete(key);
      }
    }

    await handle.set(msgId, entry);
  } catch {
    // Non-fatal — feedback just won't work for this specific message
  }
}

// ── onCommand ─────────────────────────────────────────────────────────────────

export const onCommand = async ({
  chat,
  args,
  event,
  user,
  db,
  thread,
  prefix = '',
}: AppCtx): Promise<void> => {
  const text = args.join(' ').trim();
  if (!text) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ Please provide a message to broadcast.\nUsage: ${prefix}sendnoti <message>`,
    });
    return;
  }

  const senderID = event['senderID'] as string;
  const originThreadID = event['threadID'] as string;

  // ── Resolve admin's name ───────────────────────────────────────────────────
  const adminName = (await user.getName(senderID)) ?? 'Admin';

  // ── Extract ALL media from replied message (images, gifs, videos) ──────────
  const messageReply = event['messageReply'] as Record<string, unknown> | undefined;
  let mediaItems: MediaItem[] = [];

  if (messageReply) {
    const replyAttachments =
      (messageReply['attachments'] as RawAttachment[] | undefined) ?? [];
    mediaItems = extractAllMediaAttachments(replyAttachments);
  }

  // ── Fetch group thread IDs ────────────────────────────────────────────────
  const groupThreadIds = await db.threads.getGroupIds();

  if (groupThreadIds.length === 0) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        'ℹ️ No group threads found for this session. The bot must have received at least one message in a group before broadcast is available.',
    });
    return;
  }

  // ── Broadcast ─────────────────────────────────────────────────────────────
  let sent = 0;
  const failed: string[] = [];

  for (const threadId of groupThreadIds) {
    if (threadId === originThreadID) continue;

    try {
      const notificationText =
        `📢 **Notification** — From **${adminName}**\n\n${text}\n\n` +
        `_💬 Reply to this message to send feedback to the admin._`;

      const sentMsgId = await chat.reply({
        thread_id: threadId,
        style: MessageStyle.MARKDOWN,
        message: notificationText,
        ...(mediaItems.length > 0
          ? { attachment_url: mediaItems.map((m) => ({ name: m.name, url: m.url })) }
          : {}),
      });

      // Store mapping so feedback replies can be routed back
      if (sentMsgId && typeof sentMsgId === 'string') {
        const groupName = await db.threads.getName(threadId);
        await storeInboxEntry(db, sentMsgId, {
          originThreadId: originThreadID,
          adminName,
          threadName: groupName,
          ts: Date.now(),
        });
      }

      sent++;
      await new Promise<void>((resolve) => setTimeout(resolve, SEND_DELAY_MS));
    } catch {
      failed.push(threadId);
    }
  }

  // ── Summary to admin ───────────────────────────────────────────────────────
  const mediaLabel =
    mediaItems.length === 0
      ? ''
      : mediaItems.length === 1
        ? ` (with 1 media file)`
        : ` (with ${mediaItems.length} media files)`;

  const lines: string[] = [
    `✅ Notification sent to **${sent}** group thread(s)${mediaLabel}.`,
    `🔔 If group members reply to the notification, their message will be forwarded here.`,
  ];
  if (failed.length > 0) {
    lines.push(
      `⚠️ Failed to reach **${failed.length}** thread(s) — they may have removed the bot.`,
    );
  }

  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: lines.join('\n'),
  });
};

// ── onChat — Two-way feedback router ─────────────────────────────────────────
//
// Fires on EVERY incoming message. Checks whether the message is a reply to
// a stored notification. If so, forwards the reply back to the admin's origin
// thread, and if the admin replies to THAT forwarded message, sends it back to
// the group — creating a full two-way conversation bridge.

export const onChat = async ({
  chat,
  event,
  user,
  thread,
  db,
  bot,
}: AppCtx): Promise<void> => {
  // Only process reply messages
  const messageReply = event['messageReply'] as Record<string, unknown> | undefined;
  if (!messageReply) return;

  const repliedToMsgId = (messageReply['messageID'] as string | undefined) ?? '';
  if (!repliedToMsgId) return;

  // Check if the replied-to message is a stored notification
  let inbox: Record<string, unknown> | undefined;
  try {
    if (!(await db.bot.isCollectionExist(COLLECTION_NAME))) return;
    const handle = await db.bot.getCollection(COLLECTION_NAME);
    inbox = (await handle.get(repliedToMsgId)) as Record<string, unknown> | undefined;
  } catch {
    return;
  }

  if (!inbox) return;

  const entry = inbox as unknown as InboxEntry;
  const { originThreadId, adminName, threadName } = entry;

  const senderID = event['senderID'] as string;
  const currentThreadID = event['threadID'] as string;

  // Avoid forwarding messages sent by the bot itself (loop guard)
  let botID = '';
  try {
    botID = await bot.getID();
  } catch { /* ignore */ }
  if (botID && senderID === botID) return;

  // Don't forward if we're already in the origin thread
  if (currentThreadID === originThreadId) return;

  // Resolve the replying user's name and the group name
  const [senderName, groupName] = await Promise.all([
    user.getName(senderID).catch(() => senderID),
    thread.getName(currentThreadID).catch(() => threadName ?? currentThreadID),
  ]);

  // Extract ALL media attachments from the reply (images, gifs, videos)
  const rawAttachments = (event['attachments'] as RawAttachment[] | undefined) ?? [];
  const replyMediaItems = extractAllMediaAttachments(rawAttachments);

  const replyText = (event['body'] ?? event['message'] ?? '') as string;

  // ── Forward the group member's reply to the admin's origin thread ──────────
  const mediaHint =
    replyMediaItems.length > 1 ? ` _(${replyMediaItems.length} media files)_` : '';
  const forwardText =
    `📩 **Reply from ${senderName}** in **${groupName}**:\n\n${replyText || '_(media only)_'}${mediaHint}`;

  const forwardedMsgId = await chat.reply({
    thread_id: originThreadId,
    style: MessageStyle.MARKDOWN,
    message: forwardText,
    ...(replyMediaItems.length > 0
      ? { attachment_url: replyMediaItems.map((m) => ({ name: m.name, url: m.url })) }
      : {}),
  }).catch(() => null);

  // ── Store mapping so admin can reply back to the group ─────────────────────
  // If the admin replies to the forwarded message, we route it back to the group
  if (forwardedMsgId && typeof forwardedMsgId === 'string') {
    try {
      await storeInboxEntry(db, forwardedMsgId, {
        originThreadId: currentThreadID,   // now the "origin" is the group thread
        adminName,
        threadName: groupName,
        ts: Date.now(),
      });
    } catch { /* non-fatal */ }
  }
};
