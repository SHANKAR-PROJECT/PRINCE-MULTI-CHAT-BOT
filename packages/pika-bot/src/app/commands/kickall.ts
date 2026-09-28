import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { kickRegistry } from '@/engine/lib/kick-registry.lib.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

export const config: CommandConfig = {
  name: 'kickall',
  aliases: ['removeall', 'kickeveryone'] as string[],
  version: '1.0.0',
  role: Role.THREAD_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Remove all members from the group except admins and the bot itself.',
  category: 'Thread Admin',
  usage: '',
  cooldown: 10,
  hasPrefix: true,
  platform: [
    Platforms.Discord,
    Platforms.Telegram,
    Platforms.FacebookMessenger,
  ],
};

export const onCommand = async ({
  chat,
  thread,
  bot,
  user,
  event,
}: AppCtx): Promise<void> => {
  // 1. Guard: group chats only
  if (!event['isGroup']) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ Yeh command sirf group chats mein use ho sakti hai.',
    });
    return;
  }

  const threadID = event['threadID'] as string;
  const senderID = event['senderID'] as string;
  const botID = await bot.getID();

  // 2. Fetch thread info to get participantIDs and adminIDs
  let threadInfo: Awaited<ReturnType<typeof thread.getInfo>>;
  try {
    threadInfo = await thread.getInfo();
  } catch {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        '❌ Group member list fetch karne mein error aaya. Dubara try karo.',
    });
    return;
  }

  const { participantIDs, adminIDs } = threadInfo;

  if (!participantIDs || participantIDs.length === 0) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ Member list khali hai ya fetch nahi ho saki.',
    });
    return;
  }

  // 3. Build the protected set — bot + sender (who ran the command) + all admins
  const protectedIDs = new Set<string>([botID, senderID, ...adminIDs]);

  // Members to remove: participants not in the protected set
  const toRemove = participantIDs.filter((id) => !protectedIDs.has(id));

  if (toRemove.length === 0) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        '✅ Koi non-admin member nahi mila group mein. Sab already protected hain.',
    });
    return;
  }

  // 4. Announce before starting
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: `⚙️ **${toRemove.length}** members ko remove kar raha hoon... (Admins aur bot safe hain)`,
  });

  let removed = 0;
  let failed = 0;

  // 5. Remove each member one by one
  for (const uid of toRemove) {
    // Register in kick registry so the generic leave message is suppressed
    kickRegistry.register(threadID, uid);
    try {
      await thread.removeUser(uid);
      removed++;
    } catch {
      failed++;
    }
  }

  // 6. Final report
  const lines: string[] = [];
  lines.push(`✅ **Kickall complete!**`);
  lines.push(`• Removed: **${removed}** members`);
  if (failed > 0) {
    lines.push(
      `• Failed: **${failed}** (insufficient permissions or already left)`,
    );
  }
  lines.push(`• Protected (admins + bot): **${protectedIDs.size}**`);

  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: lines.join('\n'),
  });
};
