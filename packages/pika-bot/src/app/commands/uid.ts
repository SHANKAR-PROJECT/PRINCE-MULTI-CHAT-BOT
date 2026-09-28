import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

export const config: CommandConfig = {
  name: 'uid',
  aliases: [] as string[],
  version: '1.1.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description:
    "Replies with the sender's platform user ID, or the replied user's ID. On Facebook Messenger, pass a profile URL to look up any user's UID.",
  category: 'Info',
  usage: '[facebook_profile_url]',
  cooldown: 5,
  hasPrefix: true,
  platform: [
    Platforms.Discord,
    Platforms.Telegram,
    Platforms.FacebookMessenger,
  ],
};

function isFacebookUrl(input: string): boolean {
  return /facebook\.com\//i.test(input);
}

export const onCommand = async ({
  api,
  chat,
  event,
  args,
  native,
}: AppCtx): Promise<void> => {
  const urlArg = args[0];

  // ── URL Lookup Mode (Facebook Messenger only) ───────────────────────────────
  if (urlArg && isFacebookUrl(urlArg)) {
    if (native.platform !== Platforms.FacebookMessenger) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: '❌ Profile URL lookup is only supported on Facebook Messenger.',
      });
      return;
    }

    try {
      const results = await api.getFacebookUID(urlArg);

      if (!results || results.length === 0) {
        await chat.replyMessage({
          style: MessageStyle.MARKDOWN,
          message:
            '❌ No user found for that profile URL. Make sure the URL is correct and the profile is public.',
        });
        return;
      }

      const top = results.slice(0, 3);
      const lines = top.map(
        (
          r: { userID: string; name: string; profileUrl: string; isVerified: boolean },
          i: number,
        ) => {
          const verified = r.isVerified ? ' ✅' : '';
          return `**${i + 1}. ${r.name}**${verified}\n🆔 UID: \`${r.userID}\`\n🔗 ${r.profileUrl}`;
        },
      );

      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: `🔍 **Facebook UID Lookup Result:**\n\n${lines.join('\n\n')}`,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: `❌ Failed to fetch UID: ${msg}`,
      });
    }
    return;
  }

  // ── Standard Mode: own ID or replied user's ID ──────────────────────────────
  const messageReply = event['messageReply'] as
    | Record<string, unknown>
    | undefined;

  const targetID =
    (messageReply?.['senderID'] as string | undefined) ??
    (event['senderID'] as string | undefined);
  const isReply = !!messageReply?.['senderID'];

  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: targetID
      ? isReply
        ? `**Replied user ID:** ${targetID}`
        : `**Your user ID:** ${targetID}`
      : '❌ Could not resolve user ID for this platform.',
  });
};
