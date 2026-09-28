/**
 * GroupKill — Natural Language Kickall Event Handler
 *
 * Jab koi bot admin group mein aise phrases likhta hai:
 *   "pika group uda de", "pika group khatam kar de", "piku grp dafan kar de"
 *   "group band kar", "sabko nikal" etc.
 *
 * ...to bot samajh jaata hai aur group ke sare non-admin members ko
 * remove kar deta hai (admins + bot + command sender safe rehte hain).
 *
 * Trigger conditions:
 *   1. Sender must be a bot admin (THREAD_ADMIN ya BOT_ADMIN)
 *   2. Message mein bot ka naam hona chahiye (pika / piku / prince / bot)
 *      YA message mein group-kill phrase clearly ho
 *   3. Message mein group-destroy keyword hona chahiye
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import { kickRegistry } from '@/engine/lib/kick-registry.lib.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';

export const config: EventConfig = {
  name: 'groupkill',
  eventType: ['message', 'message_reply'],
  version: '1.0.0',
  author: 'Prince Malhotra',
  description:
    'Natural language group-kill trigger — "pika group uda de" jaisi phrases par sare non-admin members ko remove karta hai.',
};

// ── Bot name keywords — message mein in mein se ek hona chahiye ──────────────
const BOT_NAMES = ['pika', 'piku', 'prince', 'bot'];

// ── Group-kill trigger phrases ─────────────────────────────────────────────
// Har pattern ek RegExp hai — message ke kisi bhi hisse mein match ho jaaye
const KILL_PATTERNS: RegExp[] = [
  /group\s+uda\s*(de|do|dena)?/i,
  /grp\s+uda\s*(de|do|dena)?/i,
  /group\s+khatam\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /grp\s+khatam\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /group\s+dafan\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /grp\s+dafan\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /group\s+band\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /grp\s+band\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /group\s+saaf\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /grp\s+saaf\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /group\s+khatm\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /sab\s*(ko|logo\s*ko)?\s*nikal\s*(de|do|dena|bahar)?/i,
  /sabko\s+nikal\s*(de|do|dena|bahar)?/i,
  /group\s+(tod|toda|todo)\s*(de|do|dena)?/i,
  /group\s+khali\s*(kar|karo|kar\s*de|kar\s*do)?/i,
  /grp\s+khali\s*(kar|karo|kar\s*de|kar\s*do)?/i,
];

function hasBotName(text: string): boolean {
  const lower = text.toLowerCase();
  return BOT_NAMES.some((name) => lower.includes(name));
}

function hasKillPhrase(text: string): boolean {
  return KILL_PATTERNS.some((r) => r.test(text));
}

export const onEvent = async ({
  api,
  chat,
  bot,
  thread,
  event,
  native,
  user,
}: AppCtx): Promise<void> => {
  try {
    const { sessionId, userId } = native;
    if (!sessionId || !userId) return;

    const senderID = (event['senderID'] as string | undefined) ?? '';
    const threadID = (event['threadID'] as string | undefined) ?? '';
    const body = ((event['body'] ?? event['message']) as string | undefined) ?? '';

    if (!senderID || !threadID || !body.trim()) return;

    // Only trigger in group chats
    if (!event['isGroup']) return;

    // Message mein kill phrase hona chahiye
    if (!hasKillPhrase(body)) return;

    // Bot ka naam bhi hona chahiye (pika/piku/prince/bot)
    if (!hasBotName(body)) return;

    // Bot khud ka message ignore karo
    const botId = await bot.getID().catch(() => '');
    if (senderID === botId) return;

    // Sirf bot admins trigger kar sakte hain
    const senderIsAdmin = await isBotAdmin(
      userId as string,
      native.platform,
      sessionId,
      senderID,
    ).catch(() => false);

    if (!senderIsAdmin) {
      await chat.replyMessage({
        message: '❌ Yeh sirf bot admins kar sakte hain. 😏',
      });
      return;
    }

    // Thread info fetch karo — participantIDs + adminIDs
    let threadInfo: Awaited<ReturnType<typeof thread.getInfo>>;
    try {
      threadInfo = await thread.getInfo();
    } catch {
      await chat.replyMessage({
        message: '❌ Group member list fetch nahi ho saki. Dubara try karo.',
      });
      return;
    }

    const { participantIDs, adminIDs } = threadInfo;

    if (!participantIDs || participantIDs.length === 0) {
      await chat.replyMessage({
        message: '❌ Member list khali hai.',
      });
      return;
    }

    // Protected set: bot + command sender + all admins
    const protectedIDs = new Set<string>([botId, senderID, ...adminIDs]);
    const toRemove = participantIDs.filter((id) => !protectedIDs.has(id));

    if (toRemove.length === 0) {
      await chat.replyMessage({
        message: '✅ Group mein koi non-admin member nahi. Sab already safe hain!',
      });
      return;
    }

    // Announce
    await chat.replyMessage({
      message: `💣 Theek hai boss! ${toRemove.length} members ko group se nikaal raha hoon... Admins safe hain. 😈`,
    });

    let removed = 0;
    let failed = 0;

    for (const uid of toRemove) {
      kickRegistry.register(threadID, uid);
      try {
        await thread.removeUser(uid);
        removed++;
      } catch {
        failed++;
      }
    }

    // Final report
    const lines: string[] = [
      `✅ **Group saaf ho gaya boss!**`,
      `• Remove kiye: **${removed}** members`,
    ];
    if (failed > 0) {
      lines.push(`• Failed: **${failed}** (permissions ya pehle nikal gaye)`);
    }
    lines.push(`• Protected (admins + bot): **${protectedIDs.size}**`);

    await chat.replyMessage({ message: lines.join('\n') });

  } catch {
    // Fire-and-forget — main pipeline crash nahi hoga
  }
};
