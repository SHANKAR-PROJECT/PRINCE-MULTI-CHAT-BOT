import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import {
  addBotAdmin,
  removeBotAdmin,
  listBotAdmins,
  isBotAdmin,
} from '@/engine/repos/credentials.repo.js';
import { isSystemAdmin } from '@/engine/repos/system-admin.repo.js';
import { OptionType } from '@/engine/modules/command/command-option.constants.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import { botRepo } from 'database';
import { detectGender } from '@/engine/utils/gender.util.js';

export const config: CommandConfig = {
  name: 'admin',
  aliases: [] as string[],
  version: '1.2.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description:
    'Manage bot admins for this session: add, list, or remove by user ID',
  category: 'Bot Admin',
  usage: '<add|list|remove> [uid]',
  cooldown: 5,
  hasPrefix: true,
  platform: [
    Platforms.Discord,
    Platforms.Telegram,
    Platforms.FacebookMessenger,
  ],
  options: [
    {
      type: OptionType.string,
      name: 'action',
      description: 'Action to perform: add, list, delete, or remove',
      required: true,
    },
    {
      type: OptionType.string,
      name: 'uid',
      description:
        'Platform user ID (required for add, delete, and remove actions)',
      required: false,
    },
  ],
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Adds a UID to the session's femaleAdminIds list.
 * Silently no-ops if botRepo doesn't support persona (e.g. old adapter) or uid already in list.
 */
async function markFemaleAdmin(
  userId: string,
  sessionId: string,
  uid: string,
): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const persona = await (botRepo as any).getPersona(userId, sessionId);
    const existing: string[] = Array.isArray(persona?.femaleAdminIds)
      ? persona.femaleAdminIds
      : [];
    if (existing.includes(uid)) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (botRepo as any).updatePersona(userId, sessionId, {
      femaleAdminIds: [...existing, uid],
    });
  } catch {}
}

/**
 * Removes a UID from the session's femaleAdminIds list (called on any remove, regardless of gender).
 * Silently no-ops if not present or adapter doesn't support persona.
 */
async function unmarkFemaleAdmin(
  userId: string,
  sessionId: string,
  uid: string,
): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const persona = await (botRepo as any).getPersona(userId, sessionId);
    const existing: string[] = Array.isArray(persona?.femaleAdminIds)
      ? persona.femaleAdminIds
      : [];
    if (!existing.includes(uid)) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (botRepo as any).updatePersona(userId, sessionId, {
      femaleAdminIds: existing.filter((id) => id !== uid),
    });
  } catch {}
}

// ─── Command handler ───────────────────────────────────────────────────────────

export const onCommand = async ({
  chat,
  user,
  args,
  event,
  native,
  usage,
  ...ctx
}: AppCtx): Promise<void> => {
  const fullCtx = { chat, user, args, event, native, usage, ...ctx } as AppCtx;
  const { userId, platform, sessionId } = native;
  const senderID = event['senderID'] as string | undefined;

  if (!userId || !platform || !sessionId) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        '❌ Cannot resolve session identity — admin commands are unavailable.',
    });
    return;
  }

  const sub = args[0]?.toLowerCase();

  if (sub === 'add' || sub === 'delete' || sub === 'remove') {
    const callerIsAuthorised = senderID
      ? (await isSystemAdmin(senderID)) ||
        (await isBotAdmin(userId, platform, sessionId, senderID))
      : false;

    if (!callerIsAuthorised) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message:
          '🚫 Only bot admins or system admins can add or remove admins.',
      });
      return;
    }
  }

  if (sub === 'add') {
    const uid = args[1];
    if (!uid) {
      await usage();
      return;
    }
    await addBotAdmin(userId, platform, sessionId, uid);
    const userName = await user.getName(uid);

    // Auto-detect gender and tag female admins so the bot addresses them as Malkin/Ma'am
    const gender = await detectGender(fullCtx, uid);
    let genderTag = '';
    if (gender === 'FEMALE') {
      await markFemaleAdmin(userId, sessionId, uid);
      genderTag = ' — Malkin mode enabled 👑';
    }

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `✅ **${userName}** is now a bot admin for this session${genderTag}.`,
    });
    return;
  }

  if (sub === 'list') {
    const admins = await listBotAdmins(userId, platform, sessionId);
    if (admins.length === 0) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: 'ℹ️ No bot admins registered for this session.',
      });
      return;
    }

    // Load persona to know which admins are female
    let femaleIds: string[] = [];
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const persona = await (botRepo as any).getPersona(userId, sessionId);
      femaleIds = Array.isArray(persona?.femaleAdminIds)
        ? persona.femaleAdminIds
        : [];
    } catch {}

    const names = await Promise.all(
      admins.map((id: string) => user.getName(id)),
    );
    const lines = admins
      .map((id: string, i: number) => {
        const genderIcon = femaleIds.includes(id) ? ' 👸' : ' 👨‍💼';
        return `${i + 1}. **${names[i] ?? id}**${genderIcon} (${id})`;
      })
      .join('\n');
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `**Bot admins for this session (${admins.length}):**\n${lines}`,
    });
    return;
  }

  if (sub === 'delete' || sub === 'remove') {
    const uid = args[1];
    if (!uid) {
      await usage();
      return;
    }
    await removeBotAdmin(userId, platform, sessionId, uid);
    // Remove from femaleAdminIds too (no-op if they weren't in the list)
    await unmarkFemaleAdmin(userId, sessionId, uid);
    const userName = await user.getName(uid);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `✅ **${userName}** has been removed from bot admins.`,
    });
    return;
  }

  await usage();
};
