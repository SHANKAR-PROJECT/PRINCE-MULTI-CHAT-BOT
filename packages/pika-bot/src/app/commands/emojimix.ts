/**
 * Emoji Mix Maker
 *
 * Combines two emojis into a single blended image using Google's Emoji Kitchen
 * via the Tenor v2 API (media_filter=png_transparent). The result is fetched
 * in-memory and sent as a PNG attachment — no temp files or conversion needed.
 *
 * Sticker note:
 *   The original WhatsApp bot converted the image to WebP with ffmpeg and sent
 *   it as a sticker. Pika-Bot has no documented sticker send type, so the result
 *   is delivered as a regular image attachment instead.
 *
 * Usage:
 *   !emojimix 😎 🥰
 *   !emix 🔥 ❄️
 */
import axios from 'axios';
import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

interface TenorResult {
  url: string;
}

interface TenorResponse {
  results: TenorResult[];
}

export const config: CommandConfig = {
  name: 'emojimix',
  aliases: ['emix'] as string[],
  version: '1.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description: 'Combine two emojis into a blended image using Google Emoji Kitchen.',
  category: 'Maker',
  usage: '<emoji1> <emoji2>',
  cooldown: 5,
  hasPrefix: true,
};

export const onCommand = async ({
  args,
  chat,
  usage,
}: AppCtx): Promise<void> => {
  const input = args.join(' ');
  const [emoji1, emoji2] = Array.from(input.matchAll(/\p{Emoji}/gu), (match) => match[0]);

  if (!emoji1 || !emoji2) return usage();

  const apiKey = process.env['GOOGLE_API_KEY'];
  if (!apiKey) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ **Emoji Mix is not configured on this deployment.**',
    });
    return;
  }

  try {
    const apiUrl =
      'https://tenor.googleapis.com/v2/featured' +
      `?key=${encodeURIComponent(apiKey)}` +
      '&contentfilter=high' +
      '&media_filter=png_transparent' +
      '&component=proactive' +
      '&collection=emoji_kitchen_v5' +
      `&q=${encodeURIComponent(emoji1)}_${encodeURIComponent(emoji2)}`;

    const { data } = await axios.get<TenorResponse>(apiUrl, { timeout: 30000 });
    const imageUrl = data?.results?.[0]?.url;
    if (!imageUrl) {
      throw new Error('No image returned. This emoji combination may not be supported.');
    }

    const { data: imgData } = await axios.get<ArrayBuffer>(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 30000,
    });

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `${emoji1} + ${emoji2} **Emoji Mix**`,
      attachment: [{ name: 'emojimix.png', stream: Buffer.from(imgData) }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ **Failed to mix emojis.**\n\`${error.message ?? 'Unknown error'}\``,
    });
  }
};