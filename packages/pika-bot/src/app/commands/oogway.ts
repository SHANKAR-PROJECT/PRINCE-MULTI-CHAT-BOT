/**
 * /oogway — Master Oogway Quote Card
 *
 * Accepts a text prompt from args and passes it to the PopCat /v2/oogway
 * endpoint. The API returns an image which is sent as a Buffer attachment.
 *
 * ⚠️  `createUrl` registry name 'popcat' is assumed.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import { createUrl } from '@/engine/utils/api.util.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

export const config: CommandConfig = {
  name: 'oogway',
  version: '1.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description: 'Generate a Master Oogway quote card with your text.',
  category: 'fun',
  usage: '<text>',
  cooldown: 5,
  hasPrefix: true,
};

export const onCommand = async ({
  chat,
  args,
  usage,
}: AppCtx): Promise<void> => {
  const text = args.join(' ').trim();
  if (!text) return usage();

  try {
    const base = createUrl('popcat', '/v2/oogway');
    if (!base) throw new Error('Failed to build Oogway API URL.');

    const res = await fetch(`${base}?text=${encodeURIComponent(text)}`);
    if (!res.ok) throw new Error(`API responded with status ${res.status}`);

    const imageBuffer = Buffer.from(await res.arrayBuffer());

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '🐢 **Master Oogway says...**',
      attachment: [{ name: 'oogway.png', stream: imageBuffer }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `⚠️ **Error:** ${error.message ?? 'Unknown error'}`,
    });
  }
};
