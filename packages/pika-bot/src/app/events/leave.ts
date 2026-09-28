import type { AppCtx } from '@/engine/types/controller.types.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import { createUrl } from '@/engine/utils/api.util.js';
import { listBotAdmins } from '@/engine/repos/credentials.repo.js';

export const config: EventConfig = {
  name: 'leave',
  eventType: ['log:unsubscribe'],
  version: '1.2.0',
  author: 'Prince Malhotra',
  description:
    'Sends a goodbye message when members leave the group; notifies bot admins when the bot itself is removed from a group',
};

// Random background images used across all greeting card variants
const BG_IMAGES = [
  'https://wallpapercave.com/wp/wp10776106.jpg',
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQk88qaiTBbD6JU0vlYMx2RjJN1V8c_bEwb5PtvQaAec7Y4_0omDCkz6BKa&s=10',
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQvVc1Jf79ZVQ7U7ON_cqidul0XmYGk2Ef6MXXzRdvPi_CyZ1BohTb_nXc&s=10',
  'https://wallpapercave.com/wp/wp13293206.jpg',
  'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS6uB9avkk2NQ5ZyxMIDJZUITX9AfNEz6NU2bsCt39WnvWW6Cuv7_Sb114&s=10',
];

// Accent colours cycled randomly in the welcome-pro variant
const THEMES = [
  '#6366f1',
  '#ec4899',
  '#10b981',
  '#f59e0b',
  '#3b82f6',
  '#ef4444',
];

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

/**
 * Builds a random wajiro goodbye image URL for a departing member.
 */
function buildGoodbyeImageUrl(opts: {
  username: string;
  avatarUrl: string;
  groupName: string;
  memberCount: number;
  wasRemoved: boolean;
}): string | null {
  const { username, avatarUrl, groupName, memberCount, wasRemoved } = opts;

  const bg = pickRandom(BG_IMAGES);
  const variant = Math.floor(Math.random() * 3);

  switch (variant) {
    case 0:
      return createUrl('wajiro', '/api/v1/greetings-2', {
        type: 'goodbye',
        avatar: avatarUrl,
        username,
        bg,
        groupname: groupName,
        member: String(memberCount),
      });

    case 1:
      return createUrl('wajiro', '/api/v1/greetings-3', {
        type: 'goodbye',
        avatar: avatarUrl,
        username,
        bg,
      });

    case 2:
    default:
      return createUrl('wajiro', '/api/v1/welcome-pro', {
        username,
        avatar_url: avatarUrl,
        title: wasRemoved ? 'REMOVED' : 'GOODBYE',
        subtitle: `FROM ${groupName.toUpperCase()}`,
        footer: `${memberCount} member${memberCount !== 1 ? 's' : ''} remaining`,
        theme: pickRandom(THEMES),
      });
  }
}

/** Returns time as DD/MM/YYYY HH:MM:SS */
function formatTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export const onEvent = async ({
  event,
  chat,
  bot,
  api,
  user,
  thread,
  native,
}: AppCtx) => {
  try {
    const logMessageData = event['logMessageData'] as
      | Record<string, unknown>
      | undefined;
    const logMessageBody = event['logMessageBody'] as string | undefined;
    const author = event['author'] as string | undefined;
    const threadID = event['threadID'] as string | undefined;

    const leftId = String(logMessageData?.['leftParticipantFbId'] ?? '');
    const botId = await bot.getID();

    // ── Bot itself was removed/left the group ────────────────────────────────
    if (leftId === botId) {
      const wasRemoved = Boolean(author && author !== botId);

      const [threadInfo, memberCount] = await Promise.all([
        thread.getInfo().catch(() => null),
        thread.getMemberCount().catch(() => 0),
      ]);

      // Resolve group name — prefer fresh API result, fall back to DB, then ID
      const groupName =
        threadInfo?.name ??
        (await thread.getName().catch(() => null)) ??
        String(threadID ?? 'Unknown Group');

      const removerName =
        wasRemoved && author
          ? await user.getName(author).catch(() => author ?? 'Unknown')
          : null;

      const removerAvatarUrl =
        wasRemoved && author
          ? await user.getAvatarUrl(author).catch(() => null)
          : null;

      const adminCount = (threadInfo?.adminIDs ?? []).length;
      const approveStr = threadInfo?.approvalMode ? 'Turn on' : 'Turn off';
      const groupEmoji = (threadInfo?.emoji as string | null | undefined) ?? '💬';
      const divider = '━━━━━━━━━━━━━━━━━━━━━━━━━━';
      const now = formatTime(new Date());

      const actionLine = wasRemoved
        ? 'User kicked bot out of group!'
        : 'Bot left the group!';

      const notifText = [
        '==== 「 NOTIFICATION 」 ====',
        divider,
        `[🐻] Group Name: ${groupName}`,
        `[🌿] Group Id: ${threadID ?? 'N/A'}`,
        `[❤️] Total Member Of Group: ${memberCount}`,
        `[🧩] Approve: ${approveStr}`,
        `[⚜️] Admins: ${adminCount}`,
        `[😸] Emoji: ${groupEmoji}`,
        divider,
        `[💕] Action Taken : ${actionLine}`,
        `[👤] Name User : ${removerName ?? 'N/A'}`,
        `[🍄] User id: ${author ?? 'N/A'}`,
        `[🌐] link Facebook: https://www.facebook.com/profile.php?id=${author ?? ''}`,
        divider,
        `[⏰] Time:  ${now}`,
      ].join('\n');

      const { userId, platform, sessionId } = native;
      if (userId && platform && sessionId) {
        const admins = await listBotAdmins(userId, platform, sessionId).catch((err: unknown) => {
          console.error('[leave] Failed to fetch bot admins:', err);
          return [] as string[];
        });
        if (admins.length === 0) {
          console.warn('[leave] No bot admins registered — skipping admin notification');
        } else {
          const e2eeBridge = (native as any).e2eeBridge as any;
          const fbClient = (native as any).fbClient as any;

          const results = await Promise.allSettled(
            admins.map(async (adminId) => {
              // Send text notification
              if (e2eeBridge) {
                try {
                  await e2eeBridge.sendE2EEMessage({
                    chatJid: `${adminId}@msgr`,
                    text: notifText,
                  });
                } catch (bridgeErr) {
                  console.warn(`[leave] Bridge DM failed for admin ${adminId}, trying fbClient:`, bridgeErr);
                  if (fbClient) {
                    try {
                      await fbClient.sendMessage({ threadId: adminId, text: notifText });
                    } catch {
                      await chat.reply({ style: MessageStyle.TEXT, message: notifText, thread_id: adminId });
                    }
                  } else {
                    await chat.reply({ style: MessageStyle.TEXT, message: notifText, thread_id: adminId });
                  }
                }
              } else if (fbClient) {
                try {
                  await fbClient.sendMessage({ threadId: adminId, text: notifText });
                } catch {
                  await chat.reply({ style: MessageStyle.TEXT, message: notifText, thread_id: adminId });
                }
              } else {
                await chat.reply({ style: MessageStyle.TEXT, message: notifText, thread_id: adminId });
              }

              // Send remover's profile picture as a separate attachment
              if (removerAvatarUrl) {
                await api.sendMessage(
                  { attachment_url: [{ name: 'profile.jpg', url: removerAvatarUrl }] },
                  adminId,
                ).catch(() => {});
              }
            }),
          );
          results.forEach((r, i) => {
            if (r.status === 'rejected') {
              console.error(`[leave] Failed to notify admin ${admins[i]}:`, r.reason);
            } else {
              console.info(`[leave] Admin ${admins[i]} notified (bot left/removed from group ${threadID})`);
            }
          });
        }
      }
      return;
    }

    // ── Regular member left/was removed ──────────────────────────────────────

    const wasRemoved = Boolean(author && author !== leftId);

    const message = logMessageBody
      ? `👋 ${logMessageBody}`
      : wasRemoved
        ? '👋 **A member has been removed** from the group.'
        : '👋 **A member has left** the group.';

    // ── Goodbye image ─────────────────────────────────────────────────────────
    const [threadInfo, memberCount] = await Promise.all([
      thread.getInfo().catch(() => null),
      thread.getMemberCount().catch(() => 0),
    ]);
    const groupName =
      threadInfo?.name ?? (await thread.getName().catch(() => 'the group'));

    const leftName = leftId
      ? await user.getName(leftId).catch(() => 'A member')
      : 'A member';

    const fallbackAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(leftName)}&background=random&size=256`;
    const avatarUrl =
      (leftId ? await user.getAvatarUrl(leftId).catch(() => null) : null) ??
      fallbackAvatar;

    const imageUrl = buildGoodbyeImageUrl({
      username: leftName,
      avatarUrl,
      groupName,
      memberCount,
      wasRemoved,
    });

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message,
      ...(imageUrl
        ? { attachment_url: [{ name: 'goodbye.png', url: imageUrl }] }
        : {}),
    });
  } catch (err) {
    console.error('❌ leave event handler failed:', err);
  }
};
