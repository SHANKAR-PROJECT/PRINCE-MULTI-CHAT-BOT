// /download — Universal Social Media Downloader (v7)
//
// Changes from v6:
//   Facebook: Switched to siputzx.my.id API — returns HD/SD streams via dl.snapcdn.app CDN.
//             Removed broken priyansh-all-dl + chocomilk chain.
//   Instagram: Replaced silently-failing yt-dlp-stream call with a clear user message.
//              Instagram's anti-scraping infrastructure blocks all automated download services
//              (confirmed via 80+ API tests; snapsave itself returns "Unable to connect to
//              Instagram server"). No working public API exists without session cookies.
//   Twitter/Threads: unchanged (priyansh-all-dl still used).

import axios from 'axios';
import { createRequire } from 'module';
import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import { createUrl } from '@/engine/utils/api.util.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

// ── CJS interop — priyansh-all-dl is a CommonJS package ─────────────────────
const _require = createRequire(import.meta.url);
const { downloadTwitterVideo } = _require('priyansh-all-dl/src/twitter') as {
  downloadTwitterVideo: (url: string) => Promise<unknown>;
};
const { downloadThreadsVideo } = _require('priyansh-all-dl/src/threads') as {
  downloadThreadsVideo: (url: string) => Promise<unknown>;
};

// ── Types ─────────────────────────────────────────────────────────────────────

interface TikTokVideoResult {
  type: 'video';
  download: string;
}
interface TikTokImageResult {
  type: 'image';
  download: string[];
}
type TikTokResult = TikTokVideoResult | TikTokImageResult;
interface TikTokDlResponse {
  result: TikTokResult;
}

// Shape returned by siputzx.my.id /api/d/facebook
interface SiputzxFbDownload {
  quality: string;
  url: string;
}
interface SiputzxFbData {
  downloads: SiputzxFbDownload[];
}
interface SiputzxFbResponse {
  status: boolean;
  data: SiputzxFbData;
}

// Shape returned by priyansh-all-dl for Twitter
interface PriyanshTwitterVideo {
  url: string;
  resolution?: string;
}
interface PriyanshTwitterResult {
  videos?: PriyanshTwitterVideo[];
  Data?: { videos?: PriyanshTwitterVideo[] };
  [key: string]: unknown;
}

// Shape returned by priyansh-all-dl for Threads
interface PriyanshThreadsData {
  video_url?: string;
  username?: string;
  id?: string;
  title?: string;
}
interface PriyanshThreadsResult {
  Data?: PriyanshThreadsData;
  video_url?: string;
  [key: string]: unknown;
}

interface PinterestResult {
  image: string;
  video: string | 'Tidak ada';
  title?: string;
}
interface PinterestDlResponse {
  result: PinterestResult;
}

// Response shape returned by yt-dlp-stream.onrender.com /api/v2/q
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

// ── Platform detection ────────────────────────────────────────────────────────

type SupportedPlatform = 'tiktok' | 'facebook' | 'pinterest' | 'youtube' | 'instagram' | 'twitter' | 'threads';

function isValidUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

// Returns true only for actual YouTube video links.
function isYouTubeVideoUrl(url: URL): boolean {
  const { hostname, pathname, searchParams } = url;
  const isYTHost =
    hostname === 'youtube.com' ||
    hostname === 'www.youtube.com' ||
    hostname === 'm.youtube.com';

  if (isYTHost) {
    if (pathname === '/watch' && searchParams.has('v')) return true;
    if (/^\/shorts\/[^/]+/.test(pathname)) return true;
    return false;
  }

  if (hostname === 'youtu.be' && pathname.length > 1) return true;

  return false;
}

// Returns true only for actual Facebook video/reel links.
function isFacebookVideoUrl(url: URL): boolean {
  const { hostname, pathname, searchParams } = url;

  if (hostname === 'fb.watch') return true;

  const isFBHost =
    hostname === 'facebook.com' ||
    hostname === 'www.facebook.com' ||
    hostname === 'm.facebook.com' ||
    hostname === 'web.facebook.com';

  if (!isFBHost) return false;

  if ((pathname === '/watch' || pathname === '/watch/') && searchParams.has('v')) return true;
  if (pathname === '/video.php' && searchParams.has('v')) return true;
  if (/\/videos\/\d+/.test(pathname)) return true;

  const reelsMatch = /\/(?:reel|reels)\/([a-zA-Z0-9_-]+)/.exec(pathname);
  if (reelsMatch && reelsMatch[1] !== 'create') return true;

  if (/^\/share\/[rv]\/[a-zA-Z0-9_-]+/.test(pathname)) return true;

  return false;
}

// Returns true only for actual Instagram reel/video links.
function isInstagramVideoUrl(url: URL): boolean {
  const { hostname, pathname } = url;

  const isIGHost =
    hostname === 'instagram.com' ||
    hostname === 'www.instagram.com' ||
    hostname === 'm.instagram.com' ||
    hostname === 'instagr.am';

  if (!isIGHost) return false;
  if (/\/(?:reel|reels|p|tv)\/[a-zA-Z0-9_-]+/.test(pathname)) return true;
  return false;
}

// Returns true for Twitter/X video status links.
function isTwitterUrl(url: URL): boolean {
  const { hostname, pathname } = url;
  const isTwitterHost =
    hostname === 'twitter.com' ||
    hostname === 'www.twitter.com' ||
    hostname === 'x.com' ||
    hostname === 'www.x.com';
  if (!isTwitterHost) return false;
  // /username/status/ID
  if (/\/[^/]+\/status\/\d+/.test(pathname)) return true;
  return false;
}

// Returns true for Threads video links.
function isThreadsUrl(url: URL): boolean {
  const { hostname, pathname } = url;
  const isThreadsHost =
    hostname === 'threads.net' || hostname === 'www.threads.net';
  if (!isThreadsHost) return false;
  // /username/post/ID
  if (/\/@?[^/]+\/post\/[a-zA-Z0-9_-]+/.test(pathname)) return true;
  // /t/ID shortlink
  if (/^\/t\/[a-zA-Z0-9_-]+/.test(pathname)) return true;
  return true;
}

function detectPlatform(value: string): SupportedPlatform | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  const { hostname } = url;

  if (
    hostname === 'tiktok.com' ||
    hostname.endsWith('.tiktok.com') ||
    hostname === 'vm.tiktok.com' ||
    hostname === 'vt.tiktok.com'
  )
    return 'tiktok';

  if (isFacebookVideoUrl(url)) return 'facebook';
  if (isInstagramVideoUrl(url)) return 'instagram';
  if (isTwitterUrl(url)) return 'twitter';
  if (isThreadsUrl(url)) return 'threads';

  if (
    hostname === 'pinterest.com' ||
    hostname.endsWith('.pinterest.com') ||
    hostname === 'pin.it'
  )
    return 'pinterest';

  if (isYouTubeVideoUrl(url)) return 'youtube';

  return null;
}

function extractUrl(message: string): string | null {
  const match = message.match(/https?:\/\/[^\s]+/);
  return match?.[0] ?? null;
}

function safeFilename(title: string, ext: string): string {
  return `${title
    .replace(/[/\\?%*:|"<>]/g, '-')
    .trim()
    .substring(0, 80)}.${ext}`;
}

// ── Config ────────────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'download',
  version: '1.0.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description:
    'Download media from TikTok, Facebook (videos/reels), Instagram (reels/posts), ' +
    'Twitter/X (videos), Threads, Pinterest, or YouTube (videos/shorts). ' +
    'Also triggers automatically when a supported video link is sent in chat.',
  category: 'Downloader',
  usage: '<url>',
  cooldown: 15,
  hasPrefix: true,
};

// ── Platform downloaders ──────────────────────────────────────────────────────

async function downloadTikTok(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '⬇️ **Downloading TikTok content...**',
  })) as string | undefined;

  try {
    const apiUrl = createUrl('deline', '/downloader/tiktok', { url: rawUrl });
    if (!apiUrl) throw new Error('Failed to build API URL.');

    const { data } = await axios.get<TikTokDlResponse>(apiUrl, {
      timeout: 30000,
    });
    const result = data?.result;
    if (!result) throw new Error('No content returned from API.');

    if (result.type === 'image') {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: `📸 **TikTok Photo Slideshow** (${result.download.length} images)`,
        attachment_url: result.download.map((url, i) => ({
          name: `tiktok-slide-${i + 1}.jpg`,
          url,
        })),
      });
    } else {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: `🎵 **TikTok Video**`,
        attachment_url: [{ name: 'tiktok-video.mp4', url: result.download }],
      });
    }
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `❌ **TikTok download failed.**\n\`${error.message ?? 'Unknown error'}\`\n\n` +
        `Make sure the video is **public** and the link is valid.`,
    });
  } finally {
    if (loadingId) await chat.unsendMessage(loadingId).catch(() => {});
  }
}

async function downloadFacebook(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '⬇️ **Downloading Facebook video...**\nFetching the best available quality.',
  })) as string | undefined;

  try {
    const apiUrl = `https://api.siputzx.my.id/api/d/facebook?url=${encodeURIComponent(rawUrl)}`;
    const { data: res } = await axios.get<SiputzxFbResponse>(apiUrl, {
      timeout: 30_000,
      headers: { Accept: 'application/json' },
    });

    if (!res?.status || !res?.data?.downloads?.length) {
      throw new Error('No downloadable video found. The video may be private or unsupported.');
    }

    const downloads = res.data.downloads;

    // Prefer HD (720p) — pick the first entry whose quality string contains "720" or "HD"
    const hd = downloads.find(
      (d) => /720|hd/i.test(d.quality),
    );
    const chosen = hd ?? downloads[0];
    if (!chosen?.url) {
      throw new Error('No downloadable video found. The video may be private or unsupported.');
    }

    const quality = chosen.quality || 'HD';
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `📥 **Facebook Video**\n` +
        `🎞 **Quality:** ${quality}`,
      attachment_url: [{ name: 'facebook-video.mp4', url: chosen.url }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `❌ **Facebook download failed.**\n\`${error.message ?? 'Unknown error'}\`\n\n` +
        `Make sure the video is **public** and the link is valid.`,
    });
  } finally {
    if (loadingId) await chat.unsendMessage(loadingId).catch(() => {});
  }
}

async function downloadTwitter(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '🐦 **Downloading Twitter/X video...**',
  })) as string | undefined;

  try {
    // x.com links need to be treated as twitter.com for priyansh-all-dl
    const normalizedUrl = rawUrl.replace(/^(https?:\/\/)(www\.)?x\.com/, '$1twitter.com');

    const result = await (downloadTwitterVideo as (url: string) => Promise<PriyanshTwitterResult>)(normalizedUrl);

    const videos: PriyanshTwitterVideo[] =
      (result as PriyanshTwitterResult)?.videos ??
      ((result as PriyanshTwitterResult)?.Data as { videos?: PriyanshTwitterVideo[] } | undefined)?.videos ??
      [];

    if (!videos.length) {
      throw new Error('No downloadable video found. The tweet may be private or contain no video.');
    }

    // Pick highest resolution available
    const pickPriority = (resolution = ''): number => {
      const width = parseInt(resolution.split('x')[0] ?? '0', 10);
      if (width >= 700) return 1;
      if (width >= 400) return 2;
      return 3;
    };
    const sorted = [...videos].sort(
      (a, b) => pickPriority(a.resolution) - pickPriority(b.resolution),
    );
    const best = sorted[0];
    if (!best?.url) throw new Error('Could not resolve video URL.');

    const quality = best.resolution ?? 'HD';
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `🐦 **Twitter/X Video**\n🎞 **Quality:** ${quality}`,
      attachment_url: [{ name: 'twitter-video.mp4', url: best.url }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `❌ **Twitter/X download failed.**\n\`${error.message ?? 'Unknown error'}\`\n\n` +
        `Make sure the tweet is **public** and contains a video.`,
    });
  } finally {
    if (loadingId) await chat.unsendMessage(loadingId).catch(() => {});
  }
}

async function downloadThreads(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '🧵 **Downloading Threads video...**',
  })) as string | undefined;

  try {
    const result = await (downloadThreadsVideo as (url: string) => Promise<PriyanshThreadsResult>)(rawUrl);

    const rawVideoUrl = (result as PriyanshThreadsResult)?.video_url;
    const data: PriyanshThreadsData | undefined =
      (result as PriyanshThreadsResult)?.Data ??
      (typeof rawVideoUrl === 'string'
        ? { video_url: rawVideoUrl }
        : undefined);

    const videoUrl = data?.video_url;
    if (!videoUrl) {
      throw new Error('No downloadable video found. The post may be private or contain no video.');
    }

    const username = data.username ? `👤 **User:** @${data.username}\n` : '';
    const postTitle = data.title ? `📝 **Caption:** ${data.title}\n` : '';

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `🧵 **Threads Video**\n${username}${postTitle}`.trimEnd(),
      attachment_url: [{ name: 'threads-video.mp4', url: videoUrl }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `❌ **Threads download failed.**\n\`${error.message ?? 'Unknown error'}\`\n\n` +
        `Make sure the post is **public** and contains a video.`,
    });
  } finally {
    if (loadingId) await chat.unsendMessage(loadingId).catch(() => {});
  }
}

async function downloadPinterest(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '📌 **Fetching Pinterest content...**',
  })) as string | undefined;

  try {
    const apiUrl = createUrl('deline', '/downloader/pinterest', {
      url: rawUrl,
    });
    if (!apiUrl) throw new Error('Failed to build API URL.');

    const { data } = await axios.get<PinterestDlResponse>(apiUrl, {
      timeout: 30000,
    });
    const result = data?.result;
    if (!result) throw new Error('No content returned from API.');

    const isVideo = result.video && result.video !== 'Tidak ada';
    const mediaUrl = isVideo ? result.video : result.image;
    const fileName = isVideo ? 'pinterest-video.mp4' : 'pinterest-image.png';

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `📌 **Pinterest ${isVideo ? 'Video' : 'Image'}**`,
      attachment_url: [{ name: fileName, url: mediaUrl as string }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `❌ **Pinterest download failed.**\n\`${error.message ?? 'Unknown error'}\`\n\n` +
        `Ensure the pin is **public** and the link is valid.`,
    });
  } finally {
    if (loadingId) await chat.unsendMessage(loadingId).catch(() => {});
  }
}

// Instagram download is not available — Instagram actively blocks all automated
// download services at the infrastructure level (confirmed: DNS-blocked in
// server environments, and even snapsave.app returns "Unable to connect to
// Instagram server"). A working solution requires a logged-in session cookie,
// which is not safe to store in a bot. We surface a clear message instead.
async function downloadInstagram(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message:
      `⚠️ **Instagram downloads are currently unavailable.**\n\n` +
      `Instagram actively blocks all automated download services — ` +
      `no public API works without a logged-in session cookie.\n\n` +
      `**Alternatives:**\n` +
      `• Open the reel in Instagram and use *Save* to save it to your device.\n` +
      `• On a browser, use **SnapSave** (snapsave.app) or **SSSSave** (ssss.to) manually.\n\n` +
      `_Link detected:_ \`${rawUrl}\``,
  });
}

async function downloadYouTube(rawUrl: string, ctx: AppCtx): Promise<void> {
  const { chat } = ctx;

  const loadingId = (await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: '🎬 **Downloading YouTube video...**\nThis may take a moment.',
  })) as string | undefined;

  try {
    const apiBase = 'https://yt-dlp-stream.onrender.com/api/v2/q';
    const apiUrl = `${apiBase}?=${encodeURIComponent(rawUrl)}`;

    const { data } = await axios.get<YtDlpStreamResponse>(apiUrl, {
      timeout: 120_000,
      headers: { Accept: 'application/json' },
    });

    if (data?.error) throw new Error(data.error);

    const mp4Url = data?.media?.mp4;
    if (!mp4Url) throw new Error('No video URL returned from API.');

    let fileName = 'youtube-video.mp4';
    try {
      const urlObj = new URL(rawUrl);
      const videoId =
        urlObj.searchParams.get('v') ??
        urlObj.pathname.split('/').filter(Boolean).pop();
      if (videoId) fileName = safeFilename(videoId, 'mp4');
    } catch {
      // Keep the fallback name
    }

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `🎬 **YouTube Video**`,
      attachment_url: [{ name: fileName, url: mp4Url }],
    });
  } catch (err) {
    const error = err as { message?: string };
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ **YouTube download failed.**\n\`${error.message ?? 'Unknown error'}\``,
    });
  } finally {
    if (loadingId) await chat.unsendMessage(loadingId).catch(() => {});
  }
}

// ── Shared router ─────────────────────────────────────────────────────────────

async function route(rawUrl: string, ctx: AppCtx): Promise<boolean> {
  const platform = detectPlatform(rawUrl);
  switch (platform) {
    case 'tiktok':
      await downloadTikTok(rawUrl, ctx);
      return true;
    case 'facebook':
      await downloadFacebook(rawUrl, ctx);
      return true;
    case 'instagram':
      await downloadInstagram(rawUrl, ctx);
      return true;
    case 'twitter':
      await downloadTwitter(rawUrl, ctx);
      return true;
    case 'threads':
      await downloadThreads(rawUrl, ctx);
      return true;
    case 'pinterest':
      await downloadPinterest(rawUrl, ctx);
      return true;
    case 'youtube':
      await downloadYouTube(rawUrl, ctx);
      return true;
    default:
      return false;
  }
}

// ── Command entry point ───────────────────────────────────────────────────────

export const onCommand = async (ctx: AppCtx): Promise<void> => {
  const { args, chat, usage } = ctx;
  const rawUrl = args[0];

  if (!rawUrl) {
    await usage();
    return;
  }

  if (!isValidUrl(rawUrl)) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '❌ **Invalid URL.** Please provide a valid link.',
    });
    return;
  }

  const handled = await route(rawUrl, ctx);

  if (!handled) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        '❌ **Unsupported or unrecognised link.**\n\n' +
        'Supported links:\n' +
        '• `tiktok.com` / `vm.tiktok.com`\n' +
        '• `facebook.com` (videos, reels, watch) / `fb.watch`\n' +
        '• `instagram.com` (reel, post, TV)\n' +
        '• `twitter.com` / `x.com` (status with video)\n' +
        '• `threads.net` (post with video)\n' +
        '• `pinterest.com` / `pin.it`\n' +
        '• `youtube.com` (watch, shorts) / `youtu.be`',
    });
  }
};

// ── onChat — passive auto-downloader ─────────────────────────────────────────

export const onChat = async (ctx: AppCtx): Promise<void> => {
  const message = (ctx.event['message'] as string | undefined) ?? '';
  if (!message) return;

  const trimmed = message.trim();
  const { prefix = '!' } = ctx;

  if (trimmed.startsWith(prefix)) return;

  const rawUrl = extractUrl(message);
  if (!rawUrl || !isValidUrl(rawUrl)) return;

  const platform = detectPlatform(rawUrl);
  if (!platform) return;

  await route(rawUrl, ctx);
};
