import type { AppCtx } from '@/engine/types/controller.types.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import { createUrl } from '@/engine/utils/api.util.js';
import { listBotAdmins } from '@/engine/repos/credentials.repo.js';
import { upsertThread } from '@/engine/repos/threads.repo.js';

export const config: EventConfig = {
  name: 'join',
  eventType: ['log:subscribe'],
  version: '1.2.0',
  author: 'Prince Malhotra',
  description:
    'Sends a welcome message when members join the group; notifies bot admins when the bot itself is added to a group',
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
 * Builds a random wajiro greeting image URL for a joining member.
 * Selects uniformly between three card styles; the background image
 * is independently randomised from BG_IMAGES on every call.
 */
function buildWelcomeImageUrl(opts: {
  username: string;
  avatarUrl: string;
  groupName: string;
  memberCount: number;
}): string | null {
  const { username, avatarUrl, groupName, memberCount } = opts;

  const bg = pickRandom(BG_IMAGES);

  const variant = Math.floor(Math.random() * 3);

  switch (variant) {
    case 0:
      return createUrl('wajiro', '/api/v1/greetings-2', {
        type: 'welcome',
        avatar: avatarUrl,
        username,
        bg,
        groupname: groupName,
        member: String(memberCount),
      });

    case 1:
      return createUrl('wajiro', '/api/v1/greetings-3', {
        type: 'welcome',
        avatar: avatarUrl,
        username,
        bg,
      });

    case 2:
    default:
      return createUrl('wajiro', '/api/v1/welcome-pro', {
        username,
        avatar_url: avatarUrl,
        title: 'WELCOME',
        subtitle: `TO ${groupName.toUpperCase()}`,
        footer: `Member #${memberCount}`,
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
    const added =
      (logMessageData?.['addedParticipants'] as Record<string, unknown>[]) ??
      [];

    if (!added.length) return;

    const botId = await bot.getID();

    // ── Bot itself was added to the group ────────────────────────────────────
    if (added.some((p) => String(p['userFbId'] ?? '') === botId)) {
      const threadID = event['threadID'] as string | undefined;
      const author = event['author'] as string | undefined;

      const [threadInfo, memberCount] = await Promise.all([
        thread.getInfo().catch(() => null),
        thread.getMemberCount().catch(() => 0),
      ]);

      // Resolve group name — prefer fresh API result, fall back to DB, then ID
      const groupName =
        threadInfo?.name ??
        (await thread.getName().catch(() => null)) ??
        String(threadID ?? 'Unknown Group');

      // Persist thread info to DB so future getName() calls resolve correctly
      // (new groups aren't in the DB yet at the moment the bot is added)
      if (threadID) {
        await upsertThread({
          id: threadID,
          platform: native.platform,
          name: groupName !== String(threadID) ? groupName : (threadInfo?.name ?? null),
          isGroup: true,
          adminIDs: threadInfo?.adminIDs ?? [],
        }).catch(() => {});
      }

      const adderName = author
        ? await user.getName(author).catch(() => author)
        : 'Unknown';

      const adderAvatarUrl = author
        ? await user.getAvatarUrl(author).catch(() => null)
        : null;

      const adminCount = (threadInfo?.adminIDs ?? []).length;
      const approveStr = threadInfo?.approvalMode ? 'Turn on' : 'Turn off';
      const groupEmoji = (threadInfo?.emoji as string | null | undefined) ?? '💬';
      const divider = '━━━━━━━━━━━━━━━━━━━━━━━━━━';
      const now = formatTime(new Date());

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
        `[💕] Action Taken : User added bot to group!`,
        `[👤] Name User : ${adderName}`,
        `[🍄] User id: ${author ?? 'N/A'}`,
        `[🌐] link Facebook: https://www.facebook.com/profile.php?id=${author ?? ''}`,
        divider,
        `[⏰] Time:  ${now}`,
      ].join('\n');

      const { userId, platform, sessionId } = native;
      if (userId && platform && sessionId) {
        const admins = await listBotAdmins(userId, platform, sessionId).catch((err: unknown) => {
          console.error('[join] Failed to fetch bot admins:', err);
          return [] as string[];
        });
        if (admins.length === 0) {
          console.warn('[join] No bot admins registered — skipping admin notification');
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
                  console.warn(`[join] Bridge DM failed for admin ${adminId}, trying fbClient:`, bridgeErr);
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

              // Send adder's profile picture as a separate attachment
              if (adderAvatarUrl) {
                await api.sendMessage(
                  { attachment_url: [{ name: 'profile.jpg', url: adderAvatarUrl }] },
                  adminId,
                ).catch(() => {});
              }
            }),
          );
          results.forEach((r, i) => {
            if (r.status === 'rejected') {
              console.error(`[join] Failed to notify admin ${admins[i]}:`, r.reason);
            } else {
              console.info(`[join] Admin ${admins[i]} notified (bot added to group ${threadID})`);
            }
          });
        }
      }
      return;
    }

    // ── Regular member joined ─────────────────────────────────────────────────

    const getName = (p: Record<string, unknown>) =>
      String(p['fullName'] || p['firstName'] || `User ${p['userFbId']}`);

    let message: string;
    if (added.length === 1) {
      message = `👋 Welcome to the group, **${getName(added[0]!)}**!`;
    } else {
      const names = added.map((p) => `• **${getName(p)}**`).join('\n');
      message = `👋 Welcome to the group!\n\n${names}`;
    }

    // ── Greeting image ────────────────────────────────────────────────────────
    const [threadInfo, memberCount] = await Promise.all([
      thread.getInfo().catch(() => null),
      thread.getMemberCount().catch(() => 0),
    ]);
    const groupName =
      threadInfo?.name ?? (await thread.getName().catch(() => 'the group'));

    const firstJoiner = added[0]!;
    const firstId = String(firstJoiner['userFbId'] ?? '');

    const fallbackAvatar = `https://ui-avatars.com/api/?name=${encodeURIComponent(getName(firstJoiner))}&background=random&size=256`;
    const avatarUrl =
      (await user.getAvatarUrl(firstId).catch(() => null)) ?? fallbackAvatar;

    const imageUrl = buildWelcomeImageUrl({
      username: getName(firstJoiner),
      avatarUrl,
      groupName,
      memberCount,
    });

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message,
      ...(imageUrl
        ? { attachment_url: [{ name: 'welcome.png', url: imageUrl }] }
        : {}),
    });
  } catch (err) {
    console.error('❌ join event handler failed:', err);
  }
};
