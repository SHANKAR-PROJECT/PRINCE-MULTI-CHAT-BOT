
/**
 * /video — YouTube Video Search and Streamer
 * API: https://prince-yt-dlp.vercel.app/api/info
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

const API_BASE = 'https://prince-yt-dlp.vercel.app/api/info';

const SEARCH_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const MAX_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 3_000;

interface YtDlpApiResponse {
  success: boolean;
  title: string;
  error?: string;
  download?: {
    video?: string;
  };
}

function safeFilename(query: string): string {
  return (
    query
      .replace(/[/\\?%*:|"<>]/g, '-')
      .replace(/\s+/g, '_')
      .trim()
      .substring(0, 80) + '.mp4'
  );
}

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatBytes(bytes: number): string {
  const kb = Math.round(bytes / 1024);
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

async function fetchWithRetry(
  url: string,
  timeoutMs: number,
  maxRetries = MAX_RETRIES,
): Promise<Response> {
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0) {
      await new Promise((resolve) =>
        setTimeout(resolve, RETRY_BASE_DELAY_MS * attempt),
      );
    }

    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.status >= 500 && attempt < maxRetries) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }

      return res;
    } catch (err) {
      lastError =
        err instanceof Error ? err : new Error(String(err));

      if (
        (err as { name?: string }).name === 'AbortError' ||
        (err as { name?: string }).name === 'TimeoutError'
      ) {
        throw err;
      }
    }
  }

  throw lastError ?? new Error('Fetch failed after retries');
}

export const config: CommandConfig = {
  name: 'video',
  aliases: ['vid', 'ytvid'] as string[],
  version: '2.1.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description:
    'Search YouTube and receive the top result as a playable MP4 video file.',
  category: 'Media',
  usage: '<search query or YouTube URL>',
  cooldown: 15,
  hasPrefix: true,
};

export const onCommand = async ({
  chat,
  args,
  usage,
}: AppCtx): Promise<void> => {
  if (args.length === 0) {
    await usage();
    return;
  }

  const query = args.join(' ').trim();

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: `🔍 Searching for **${query}**...`,
  })) as string | undefined;

  const updateLoading = (message: string): Promise<void> => {
    if (!loadingId) return Promise.resolve();

    return chat
      .editMessage({
        style: MessageStyle.MARKDOWN,
        message_id_to_edit: loadingId,
        message,
      })
      .catch(() => {});
  };

  const dismissLoading = (): Promise<void> =>
    loadingId
      ? chat.unsendMessage(loadingId).catch(() => {})
      : Promise.resolve();

  try {
    // Step 1: Request video information from the new API.
    const isUrl = /(?:youtube\.com|youtu\.be)/i.test(query);
    const param = isUrl ? 'url' : 'q';

    const apiUrl = new URL(API_BASE);
    apiUrl.searchParams.set(param, query);

    const searchRes = await fetchWithRetry(
      apiUrl.toString(),
      SEARCH_TIMEOUT_MS,
    );

    if (!searchRes.ok) {
      throw new Error(`API returned HTTP ${searchRes.status}`);
    }

    const apiData =
      (await searchRes.json()) as YtDlpApiResponse;

    if (!apiData.success) {
      throw new Error(apiData.error || 'Video search failed.');
    }

    const mp4Url = apiData.download?.video;

    if (!mp4Url) {
      throw new Error('API did not return a video download URL.');
    }

    // Step 2: Download the video.
    await updateLoading(`⬇️ Downloading **${query}**...`);

    const videoRes = await fetchWithRetry(
      mp4Url,
      DOWNLOAD_TIMEOUT_MS,
    );

    if (!videoRes.ok) {
      throw new Error(`Video download failed: HTTP ${videoRes.status}`);
    }

    const videoBuffer = Buffer.from(
      await videoRes.arrayBuffer(),
    );

    if (videoBuffer.length === 0) {
      throw new Error('The downloaded video file is empty.');
    }

    // Step 3: Send video attachment.
    await dismissLoading();

    const caption = [
      `🎬 **${apiData.title || query}**`,
      '',
      `📦 **File Size:** ${formatBytes(videoBuffer.length)}`,
    ].join('\n');

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: caption,
      attachment: [
        {
          name: safeFilename(apiData.title || query),
          stream: videoBuffer,
        },
      ],
    });
  } catch (err) {
    const error =
      err instanceof Error ? err.message : String(err);

    await dismissLoading();

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: [
        `❌ **Could not retrieve video for** \`${query}\``,
        `\`${error}\``,
      ].join('\n'),
    });
  }
};
      
