/**
 * pp.ts — Profile Picture Command
 *
 * Sends the profile photo of:
 *  - The replied-to user (if command is used as a reply)
 *  - A mentioned user (if @mention is included)
 *  - The command sender themselves (fallback)
 */

import axios from 'axios';
import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

export const config: CommandConfig = {
  name: 'pp',
  aliases: ['dp', 'profilepic', 'avatar'] as string[],
  version: '1.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description: "Sends a user's profile picture. Reply to a message or @mention someone.",
  category: 'Utility',
  usage: '[@mention] — or reply to a message',
  cooldown: 5,
  hasPrefix: true,
};

export const onCommand = async ({ chat, event, user }: AppCtx): Promise<void> => {
  // ── Resolve target user ──────────────────────────────────────────────────────
  const messageReply = event['messageReply'] as Record<string, unknown> | undefined;
  const mentions = event['mentions'] as Record<string, string> | undefined;
  const mentionIDs = Object.keys(mentions ?? {});
  const senderID = event['senderID'] as string | undefined;

  // Priority: replied user → mentioned user → self
  const targetID: string | undefined =
    (messageReply?.['senderID'] as string | undefined) ??
    (mentionIDs.length > 0 ? mentionIDs[0] : undefined) ??
    senderID;

  if (!targetID) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ User ID resolve nahi ho saka is platform pe.',
    });
    return;
  }

  // ── Resolve display name ─────────────────────────────────────────────────────
  let displayName = 'User';
  try {
    const info = await user.getInfo(targetID);
    displayName = info.name || displayName;
  } catch {
    try {
      displayName = await user.getName(targetID);
    } catch { /* keep default */ }
  }

  // ── Fetch avatar URL ─────────────────────────────────────────────────────────
  let avatarUrl: string | null = null;
  try {
    avatarUrl = await user.getAvatarUrl(targetID);
  } catch { /* handled below */ }

  if (!avatarUrl) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `😔 **${displayName}** ki profile picture nahi mili.\n\nHo sakta hai:\n• Privacy settings ON ho\n• Is platform pe photo available nahi`,
    });
    return;
  }

  // ── Download image as buffer ─────────────────────────────────────────────────
  let imageBuffer: Buffer;
  try {
    const { data } = await axios.get<Buffer>(avatarUrl, {
      responseType: 'arraybuffer',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
          '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
      timeout: 10_000,
    });
    imageBuffer = Buffer.from(data);
  } catch {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ **${displayName}** ki profile picture download nahi ho saki. Dobara try karo.`,
    });
    return;
  }

  // ── Detect extension from URL ────────────────────────────────────────────────
  const urlPath = avatarUrl.split('?')[0] ?? '';
  const ext = urlPath.endsWith('.png') ? 'png' : 'jpg';
  const filename = `pp_${targetID}.${ext}`;

  // ── Send ─────────────────────────────────────────────────────────────────────
  const isSelf = targetID === senderID && !messageReply?.['senderID'] && mentionIDs.length === 0;
  const caption = isSelf
    ? `🖼️ **Teri profile picture, ${displayName}!**`
    : `🖼️ **${displayName}** ki profile picture`;

  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: caption,
    attachment: [{ name: filename, stream: imageBuffer }],
  });
};
