/**
 * /play — YouTube Audio Search and Streamer
 *
 * Flow:
 *   1. Search YouTube with yt-search → top video URL + metadata
 *   2. Call yt-dlp-stream API → get mp3 URL
 *   3. Download MP3 into memory buffer
 *   4. Send audio buffer directly (no temp file race condition)
 *
 * API: https://yt-dlp-stream.onrender.com/api/v2/q?=<url>
 * Aliases: /song, /music
 */

import axios from 'axios';
import { createRequire } from 'module';
import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

const require = createRequire(import.meta.url);
const yts = require('yt-search') as (q: string) => Promise<{
  videos: Array<{ title: string; url: string; timestamp: string; author: { name: string } }>;
}>;

interface YtDlpStreamMedia {
  mp4: string;
  mp3: string;
}
interface YtDlpStreamResponse {
  credit?: string;
  version?: string;
  media: YtDlpStreamMedia;
  ApiCount?: number;
  ms?: number;
  error?: string;
}

const YTDL_API = 'https://yt-dlp-stream.onrender.com/api/v2/q';
const MAX_SIZE_MB = 25;

export const config: CommandConfig = {
  name: 'play',
  aliases: ['song', 'music'] as string[],
  version: '6.1.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description: 'Search YouTube and send the top result as a playable MP3.',
  category: 'Media',
  usage: '<song name or YouTube URL>',
  cooldown: 15,
  hasPrefix: true,
};

export const onCommand = async ({ chat, args, usage }: AppCtx): Promise<void> => {
  if (!args.length) {
    await usage();
    return;
  }

  const query = args.join(' ').trim();

  const searchMsgId = (await chat.replyMessage({
    message: `🔍 | "${query}" dhoondh raha hoon...`,
  })) as string | undefined;

  const dismiss = () =>
    searchMsgId ? chat.unsendMessage(searchMsgId).catch(() => {}) : Promise.resolve();

  try {
    // 1. Search YouTube
    const result = await yts(query);
    if (!result?.videos?.length) {
      await dismiss();
      await chat.replyMessage({ message: '❌ | Koi result nahi mila, doosra naam try karo!' });
      return;
    }

    const video = result.videos[0]!;

    if (searchMsgId) {
      await chat
        .editMessage({
          style: MessageStyle.TEXT,
          message_id_to_edit: searchMsgId,
          message: `⏳ | "${video.title}" ka audio aa raha hai...`,
        })
        .catch(() => {});
    }

    // 2. Get mp3 URL from yt-dlp-stream API
    const apiRes = await axios.get<YtDlpStreamResponse>(
      `${YTDL_API}?=${encodeURIComponent(video.url)}`,
      { timeout: 120_000, headers: { Accept: 'application/json' } },
    );

    if (apiRes.data?.error) throw new Error(apiRes.data.error);

    const mp3Url = apiRes.data?.media?.mp3;
    if (!mp3Url || !mp3Url.startsWith('http')) {
      await dismiss();
      await chat.replyMessage({ message: '❌ | API se audio nahi mila, thodi der baad try karo!' });
      return;
    }

    // 3. Download MP3 into memory buffer (avoids temp-file race conditions)
    const dlRes = await axios.get<ArrayBuffer>(mp3Url, {
      responseType: 'arraybuffer',
      timeout: 60_000,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });

    const audioBuffer = Buffer.from(dlRes.data);

    if (!audioBuffer.length) {
      await dismiss();
      await chat.replyMessage({ message: '❌ | Download fail ho gaya (empty file), dobara try karo!' });
      return;
    }

    const sizeMB = audioBuffer.length / (1024 * 1024);
    if (sizeMB > MAX_SIZE_MB) {
      await dismiss();
      await chat.replyMessage({
        message: `❌ | File ${sizeMB.toFixed(1)}MB hai (limit 25MB)\n📥 Direct link: ${mp3Url}`,
      });
      return;
    }

    await dismiss();

    // 4. Send buffer directly — no temp file, no race condition
    await chat.replyMessage({
      message: `🎶 | ${video.title}\n👤 ${video.author?.name || 'Unknown'} | ⏱ ${video.timestamp || ''}`,
      attachment: [{ name: 'song.mp3', stream: audioBuffer }],
    });
  } catch (err) {
    await dismiss();
    const error = err as { message?: string };
    await chat.replyMessage({
      message: `❌ | Kuch toh gadbad ho gayi: ${error.message ?? 'Unknown error'}`,
    });
  }
};
