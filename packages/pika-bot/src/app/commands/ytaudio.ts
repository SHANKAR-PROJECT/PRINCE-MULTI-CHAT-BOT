/**
 * YouTube Audio Downloader
 *
 * Downloads the audio track of a YouTube video as an MP3.
 * Uses yt-dlp-stream API (same as play/download/sing commands).
 * Pass `-d` or `--document` anywhere in the command to send it as a document.
 */

import axios from 'axios';
import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

// ── Types ─────────────────────────────────────────────────────────────────────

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

// ── Constants ─────────────────────────────────────────────────────────────────

const YTDL_API = 'https://yt-dlp-stream.onrender.com/api/v2/q';

// ── Helpers ───────────────────────────────────────────────────────────────────

function isValidUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function isYouTubeUrl(value: string): boolean {
  try {
    const { hostname } = new URL(value);
    return (
      hostname === 'youtube.com' ||
      hostname === 'www.youtube.com' ||
      hostname === 'm.youtube.com' ||
      hostname === 'youtu.be' ||
      hostname === 'music.youtube.com'
    );
  } catch {
    return false;
  }
}

function getVideoId(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    return (
      url.searchParams.get('v') ??
      url.pathname.split('/').filter(Boolean).pop() ??
      'audio'
    );
  } catch {
    return 'audio';
  }
}

// ── Config ────────────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'youtubeaudio',
  aliases: ['yta', 'ytaudio', 'ytmp3'] as string[],
  version: '2.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description:
    'Download YouTube audio as MP3. ' +
    'Add `-d` or `--document` to send as a file instead of audio.',
  category: 'Downloader',
  usage: '<youtube-url> [-d|--document]',
  cooldown: 20,
  hasPrefix: true,
};

// ── Command Entry Point ───────────────────────────────────────────────────────

export const onCommand = async ({
  args,
  chat,
  usage,
}: AppCtx): Promise<void> => {
  const FLAG_TOKENS = new Set(['-d', '--document']);
  const urlTokens = args.filter((a) => !FLAG_TOKENS.has(a.toLowerCase()));
  const rawUrl = urlTokens[0];

  if (!rawUrl) {
    await usage();
    return;
  }

  if (!isValidUrl(rawUrl)) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ **Invalid URL.** Please provide a valid YouTube link.',
    });
    return;
  }

  if (!isYouTubeUrl(rawUrl)) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        '❌ **Not a YouTube URL.**\nOnly `youtube.com` and `youtu.be` links are supported.',
    });
    return;
  }

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '🎵 **Downloading audio...**\nThis may take a moment.',
  })) as string | undefined;

  try {
    // 1. Get mp3 URL from yt-dlp-stream API
    const apiRes = await axios.get<YtDlpStreamResponse>(
      `${YTDL_API}?=${encodeURIComponent(rawUrl)}`,
      { timeout: 120_000, headers: { Accept: 'application/json' } },
    );

    if (apiRes.data?.error) throw new Error(apiRes.data.error);

    const mp3Url = apiRes.data?.media?.mp3;
    if (!mp3Url || !mp3Url.startsWith('http')) {
      throw new Error('No download URL returned from API.');
    }

    // 2. Download into memory buffer — no temp file, no race condition
    const { data: audioData } = await axios.get<ArrayBuffer>(mp3Url, {
      responseType: 'arraybuffer',
      timeout: 60_000,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });

    const audioBuffer = Buffer.from(audioData);

    if (!audioBuffer.length) {
      throw new Error('Empty file received from download URL.');
    }

    if (loadingId) {
      await chat.unsendMessage(loadingId).catch(() => {});
    }

    const videoId = getVideoId(rawUrl);
    const fileName = `${videoId}.mp3`;

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `🎵 **YouTube Audio**\n🔗 ${rawUrl}`,
      attachment: [{ name: fileName, stream: audioBuffer }],
    });
  } catch (err) {
    const error = err as { message?: string };

    if (loadingId) {
      await chat.unsendMessage(loadingId).catch(() => {});
    }

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ **Download failed.**\n\`${error.message ?? 'Unknown error'}\``,
    });
  }
};
