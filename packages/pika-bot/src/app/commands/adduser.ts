/**
 * /adduser — Add a User to the Current Group
 *
 * Adds a user to the current group thread by their UID.
 * Bot admin / thread admin only.
 *
 * Usage:
 *   .adduser 61553313130094
 *   .adduser 61553313130094 61553313130095   ← multiple UIDs at once
 *
 * Platform: Facebook Messenger only (fca addUserToGroup API)
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { OptionType } from '@/engine/modules/command/command-option.constants.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

export const config: CommandConfig = {
  name: 'adduser',
  aliases: ['add', 'addmember'] as string[],
  version: '1.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description: 'Add one or more users to the current group by their UID(s).',
  category: 'Bot Admin',
  usage: '<uid> [uid2] [uid3 …]',
  cooldown: 5,
  hasPrefix: true,
  platform: [Platforms.FacebookMessenger],
  options: [
    {
      type: OptionType.string,
      name: 'uid',
      description: 'Facebook UID(s) to add — space-separated for multiple',
      required: true,
    },
  ],
};

/**
 * Convert Unicode fancy/bold digits → plain ASCII digits.
 * Handles: Mathematical Bold/Double-Struck/Sans-Serif/Monospace (U+1D7CE–1D7FF)
 * and Fullwidth digits (U+FF10–FF19) commonly pasted from Facebook.
 */
function normalizeDigits(str: string): string {
  return [...str]
    .map((ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      if (cp >= 0xff10 && cp <= 0xff19) return String(cp - 0xff10); // fullwidth ０-９
      if (cp >= 0x1d7ce && cp <= 0x1d7ff) return String((cp - 0x1d7ce) % 10); // math digits
      return ch;
    })
    .join('');
}

export const onCommand = async ({
  chat,
  api,
  thread,
  bot,
  user,
  event,
  args,
  prefix = '',
}: AppCtx): Promise<void> => {
  // ── Guard: group only ───────────────────────────────────────────────────────
  if (!event['isGroup']) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ Yeh command sirf group chats mein kaam karta hai.',
    });
    return;
  }

  // ── Collect UIDs from args — normalize Unicode digits first ────────────────
  const uids = args
    .map((a) => normalizeDigits(a.trim()))
    .filter((a) => /^\d{5,30}$/.test(a));

  if (uids.length === 0) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `❌ Koi valid UID nahi mila.\n` +
        `**Usage:** \`${prefix}adduser <uid>\`\n` +
        `**Example:** \`${prefix}adduser 61553313130094\`\n\n` +
        `Multiple users bhi add kar sakte ho:\n` +
        `\`${prefix}adduser 61553313130094 61553313130095\``,
    });
    return;
  }

  // ── Guard: prevent adding the bot itself ────────────────────────────────────
  const botID = await bot.getID().catch(() => '');
  const filteredUids = botID ? uids.filter((id) => id !== botID) : uids;

  if (filteredUids.length === 0) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ Bot ko khud add nahi kar sakte — woh already group mein hai.',
    });
    return;
  }

  const threadID = event['threadID'] as string;

  // ── Fetch current participants BEFORE adding (for verification later) ────────
  let participantsBefore: Set<string> = new Set();
  try {
    const ids = await api.getParticipantIDs(threadID);
    participantsBefore = new Set(ids);
  } catch {
    // Platform doesn't support participant fetch — skip verification
  }
  const canVerify = participantsBefore.size > 0;

  // ── Processing message (so user knows it started) ───────────────────────────
  if (filteredUids.length > 1) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `⏳ ${filteredUids.length} users add kar raha hun, ek second...`,
    });
  }

  // ── Add each UID ────────────────────────────────────────────────────────────
  const added: string[] = [];
  const failed: string[] = [];
  const alreadyIn: string[] = [];

  for (const uid of filteredUids) {
    // Check if already a member
    if (canVerify && participantsBefore.has(uid)) {
      const name = await user.getName(uid).catch(() => uid);
      const label = name !== uid ? `**${name}** (\`${uid}\`)` : `\`${uid}\``;
      alreadyIn.push(label);
      continue;
    }

    try {
      await thread.addUser(uid);

      // ── Post-add verification: wait 1.5s then check participants ──────────
      let confirmed = false;
      if (canVerify) {
        await new Promise<void>((r) => setTimeout(r, 1500));
        try {
          const fresh = await api.getParticipantIDs(threadID);
          confirmed = fresh.includes(uid);
        } catch {
          confirmed = true; // Can't verify — assume success
        }
      } else {
        confirmed = true; // No verification available
        await new Promise<void>((r) => setTimeout(r, 400));
      }

      const name = await user.getName(uid).catch(() => uid);
      const label = name !== uid ? `**${name}** (\`${uid}\`)` : `\`${uid}\``;

      if (confirmed) {
        added.push(label);
      } else {
        failed.push(
          `\`${uid}\` _(Facebook ne add nahi hone diya — bot admin nahi ya user ki privacy settings)_`,
        );
      }
    } catch {
      failed.push(`\`${uid}\``);
    }
  }

  // ── Summary ─────────────────────────────────────────────────────────────────
  const lines: string[] = [];

  if (added.length > 0) {
    lines.push(`✅ **${added.length}** user(s) successfully add hue:\n${added.map((n) => `• ${n}`).join('\n')}`);
  }
  if (alreadyIn.length > 0) {
    lines.push(`ℹ️ **${alreadyIn.length}** user(s) already group mein hain:\n${alreadyIn.map((n) => `• ${n}`).join('\n')}`);
  }
  if (failed.length > 0) {
    lines.push(
      `❌ **${failed.length}** UID(s) add nahi hue:\n${failed.map((n) => `• ${n}`).join('\n')}\n\n` +
      `**Possible reasons:**\n` +
      `• Bot group ka admin nahi hai\n` +
      `• User ne group add allow nahi kiya (privacy settings)\n` +
      `• E2EE / encrypted group mein API se add nahi hota`,
    );
  }

  if (lines.length === 0) {
    lines.push('⚠️ Kuch nahi hua — check karo ki UIDs sahi hain.');
  }

  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: lines.join('\n\n'),
  });
};
