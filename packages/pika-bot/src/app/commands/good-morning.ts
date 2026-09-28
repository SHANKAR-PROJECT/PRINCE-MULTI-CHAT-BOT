/**
 * /goodmorning — Passive Good Morning Responder
 *
 * Automatically replies with a random Good Morning GIF + warm message whenever
 * anyone in the thread types "gm", "good morning", "goodmorning", etc.
 *
 * Author: Prince Malhotra (DEVLOPER-PRINCE)
 *
 * onChat     — passive keyword listener; fires greeting when triggered
 * onCommand  — /goodmorning on | off | status
 *
 * Thread settings stored in bot_threads_session.data → "goodmorning_settings":
 *   { enabled: boolean }
 *
 * Enabled by default. Thread admins can toggle it off.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import type { NamedUrlAttachment } from '@/engine/adapters/models/interfaces/api.interfaces.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';

// ── Constants ──────────────────────────────────────────────────────────────────

const SETTINGS_COLLECTION = 'goodmorning_settings';

// ── GIF pool ──────────────────────────────────────────────────────────────────
const GIFS = [
  'https://i.imgur.com/i8F70T9.gif',
  'https://i.imgur.com/yhmCAjC.gif',
  'https://i.imgur.com/hOc04wc.gif',
  'https://i.imgur.com/aQgpocY.gif',
  'https://i.imgur.com/pzLj6IX.gif',
];

// ── Message pool — {name} replaced with sender's first name ───────────────────
const MESSAGES = [
  '🌄 ɢᴏᴏᴅ ᴍᴏʀɴɪɴɢ, {name}! ᴛʀʏ ꜱᴏᴍᴇ ᴄᴏꜰꜰᴇᴇ ᴏʀ ᴛᴇᴀ ᴛᴏ ᴡᴀᴋᴇ ʏᴏᴜ ᴜᴘ ☀️☕',
  '🌅 ɢᴏᴏᴅ ᴍᴏʀɴɪɴɢ, {name}! ʜᴀᴠᴇ ᴀ ᴡᴏɴᴅᴇʀꜰᴜʟ ᴅᴀʏ ✨',
  '🌞 ɢᴏᴏᴅ ᴍᴏʀɴɪɴɢ, {name}! ʟᴇᴛ\'ꜱ ᴍᴀᴋᴇ ᴛʜɪꜱ ᴅᴀʏ ᴀᴡᴇꜱᴏᴍᴇ 🌻',
  '🌄 Very Good Morning {name} babu! Aaj ka din ekdum mast rahe! 🙌',
  '☀️ Good Morning {name}! Uth jao, duniya intezaar kar rahi hai! 😄',
  '🌸 Good Morning {name}! Smile karo — ek naya din, ek naya mauka! 💪',
  '🌤️ Wakey wakey {name}! Good morning — aaj sab kuch achha hoga! 🎉',
  '🌻 GM {name}! Subah ho gayi, ab toh uthna padega 😂☀️',
];

// ── Trigger keywords (case-insensitive) ───────────────────────────────────────
// A message triggers if, after lowercasing and trimming, it IS one of these,
// STARTS WITH one of these (followed by space/punctuation), or contains
// " <keyword>" (word-boundary on the left via space).
const TRIGGERS = [
  'good morning',
  'good morng',
  'good mrng',
  'goodmorning',
  'gud morning',
  'gud morng',
  'gm',
  'gm!',
  'gm.',
  'g.m.',
  'morning',
  'subah',
  'subh prabhat',
  'shubh prabhat',
  'suprabhat',
];

// ── Helpers ───────────────────────────────────────────────────────────────────

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function isTrigger(body: string): boolean {
  const lower = body.trim().toLowerCase();
  return TRIGGERS.some(
    (kw) =>
      lower === kw ||
      lower.startsWith(kw + ' ') ||
      lower.startsWith(kw + '!') ||
      lower.startsWith(kw + '.') ||
      lower.startsWith(kw + ',') ||
      lower.includes(' ' + kw + ' ') ||
      lower.includes(' ' + kw + '!') ||
      lower.includes(' ' + kw + '.') ||
      lower.endsWith(' ' + kw),
  );
}

async function readEnabled(db: AppCtx['db'], threadID: string): Promise<boolean> {
  try {
    const coll = db.threads.collection(threadID);
    if (await coll.isCollectionExist(SETTINGS_COLLECTION)) {
      const s = await coll.getCollection(SETTINGS_COLLECTION);
      const v = (await s.get('enabled')) as boolean | undefined;
      return v !== false; // default true
    }
  } catch {}
  return true;
}

async function writeEnabled(
  db: AppCtx['db'],
  threadID: string,
  enabled: boolean,
): Promise<void> {
  const coll = db.threads.collection(threadID);
  if (!(await coll.isCollectionExist(SETTINGS_COLLECTION))) {
    await coll.createCollection(SETTINGS_COLLECTION);
  }
  const s = await coll.getCollection(SETTINGS_COLLECTION);
  await s.set('enabled', enabled);
}

// ── Module config ─────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'goodmorning',
  aliases: ['gm-toggle', 'gmtoggle'] as string[],
  version: '1.2.0',
  role: Role.THREAD_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Jab bhi koi "gm", "good morning", "goodmorning" likhe — bot GIF aur warm message bhejta hai. Toggle: on/off.',
  category: 'Fun',
  usage: 'on | off | status',
  cooldown: 3,
  hasPrefix: true,
};

// ── Passive chat listener ─────────────────────────────────────────────────────

export const onChat = async ({ chat, event, api, db }: AppCtx): Promise<void> => {
  try {
    const rawBody =
      (event['body'] as string | undefined) ??
      (event['message'] as string | undefined) ??
      '';
    if (!rawBody.trim()) return;
    if (!isTrigger(rawBody)) return;

    const threadID = (event['threadID'] as string | undefined) ?? '';
    if (threadID && !(await readEnabled(db, threadID))) return;

    const senderID = (event['senderID'] as string | undefined) ?? '';
    const messageID = (event['messageID'] as string | undefined) ?? '';

    // Resolve sender name — falls back to DB via getUserName (permanent UID fix)
    let senderName = 'dost';
    if (senderID) {
      try {
        const infoMap = await api.getUserInfo([senderID]);
        const n = infoMap[senderID]?.name;
        if (n && !/^User \d+$/.test(n)) senderName = n.split(' ')[0] ?? n;
      } catch {
        try {
          const dbName = await api.getUserName(senderID);
          if (dbName && !/^User \d+$/.test(dbName) && dbName !== 'Unknown user') {
            senderName = dbName.split(' ')[0] ?? dbName;
          }
        } catch { /* use default */ }
      }
    }

    const gif = pickRandom(GIFS);
    const message = pickRandom(MESSAGES).replace('{name}', senderName);

    // React to the original message first (best-effort).
    if (messageID) {
      await chat.reactMessage({ emoji: '🌇', messageID }).catch(() => {});
    }

    // Tier-1: GIF as file attachment with caption (works on Replit / fresh session).
    // Tier-2: GIF URL in text body — Messenger renders imgur URLs as playable GIFs,
    //         so even on Render (where fca's Graph API upload is rate-limited) the
    //         user still sees the animation.
    // Tier-3: Text-only last resort — user always gets a greeting no matter what.
    try {
      const gifAttachment: NamedUrlAttachment = { name: 'good-morning.gif', url: gif };
      await chat.replyMessage({
        style: MessageStyle.TEXT,
        message,
        attachment_url: [gifAttachment],
      });
    } catch {
      try {
        // File upload failed (degraded session / rate-limited IP) — send URL inline.
        // Facebook Messenger clients auto-expand imgur .gif URLs into playable GIFs.
        await chat.replyMessage({
          style: MessageStyle.TEXT,
          message: `${message}\n${gif}`,
        });
      } catch {
        // Absolute last resort — plain text greeting
        await chat.replyMessage({
          style: MessageStyle.TEXT,
          message,
        }).catch(() => {});
      }
    }
  } catch {
    // Never crash the chat loop
  }
};

// ── /goodmorning command (toggle) ─────────────────────────────────────────────

export const onCommand = async ({ chat, args, db, event }: AppCtx): Promise<void> => {
  const threadID = (event['threadID'] as string | undefined) ?? '';
  const sub = (args[0] ?? '').toLowerCase();

  if (sub === 'on') {
    await writeEnabled(db, threadID, true);
    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message: '✅ Good Morning auto-reply ON kar diya! Ab "gm" / "good morning" par bot respond karega. 🌅',
    });
    return;
  }

  if (sub === 'off') {
    await writeEnabled(db, threadID, false);
    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message: '🔕 Good Morning auto-reply OFF kar diya. Koi greet nahi karega ab.',
    });
    return;
  }

  if (sub === 'status') {
    const enabled = await readEnabled(db, threadID);
    await chat.replyMessage({
      style: MessageStyle.TEXT,
      message: `📊 Good Morning auto-reply: ${enabled ? '✅ ON' : '🔕 OFF'}`,
    });
    return;
  }

  // Default: show usage
  await chat.replyMessage({
    style: MessageStyle.TEXT,
    message:
      '🌅 Good Morning Auto-Reply\n\nUsage:\n  /goodmorning on    — start karo\n  /goodmorning off   — band karo\n  /goodmorning status — dekho kya chal raha hai\n\nKeywords jo trigger karte hain: gm, good morning, goodmorning, morning, subah, aur aur bhi 😄',
  });
};
