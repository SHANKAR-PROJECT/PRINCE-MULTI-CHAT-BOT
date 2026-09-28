/**
 * /automeme — Passive Auto Meme Sender
 *
 * Sends a random meme image to the thread every N messages (configurable,
 * default 10). Meme URLs are fetched from a GitHub raw txt file — one imgbb
 * URL per line. The list is cached in memory for the session.
 *
 * Always waits 5 seconds before sending so it never overlaps with a rankup
 * level-up card that fired on the same message.
 *
 * onChat  — passive counter; fires meme when threshold is hit
 * onCommand — /automeme on | off | interval <n> | status
 *
 * Thread settings stored in bot_threads_session.data → "automeme_settings":
 *   { enabled: boolean, interval: number }
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { OptionType } from '@/engine/modules/command/command-option.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import axios from 'axios';

// ─── Constants ────────────────────────────────────────────────────────────────

const MEME_TXT_URL =
  'https://raw.githubusercontent.com/SHREYA-JI/MEMES/main/MEME.txt';

/** Default: send a meme every 10 messages per thread. */
const DEFAULT_INTERVAL = 10;

/** Seconds to wait before sending the meme (avoids overlapping with rankup). */
const SEND_DELAY_MS = 5000;

const SETTINGS_COLLECTION = 'automeme_settings';

// ─── Module Config ────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'automeme',
  aliases: ['memeauto', 'autom'] as string[],
  version: '1.0.0',
  role: Role.THREAD_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Auto-sends a random meme every N messages in the thread. on/off/interval/status.',
  category: 'Fun',
  usage: 'on | off | interval <number> | status',
  cooldown: 5,
  hasPrefix: true,
};

// ─── In-memory stores ─────────────────────────────────────────────────────────

/** Message counter per thread — resets after each meme send. */
const msgCounter = new Map<string, number>();

/** Cached meme URL list — fetched once per session. */
let memeCache: string[] | null = null;
let memeCacheTs = 0;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 min

// ─── Meme fetcher ─────────────────────────────────────────────────────────────

async function fetchMemeList(): Promise<string[]> {
  const now = Date.now();
  if (memeCache && now - memeCacheTs < CACHE_TTL_MS) return memeCache;

  try {
    const res = await axios.get<string>(MEME_TXT_URL, { timeout: 8000 });
    const lines = res.data
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('http'));
    if (lines.length > 0) {
      memeCache = lines;
      memeCacheTs = now;
      return lines;
    }
  } catch {
    // Use stale cache if available
    if (memeCache) return memeCache;
  }
  return [];
}

function randomMemeUrl(list: string[]): string | null {
  if (list.length === 0) return null;
  return list[Math.floor(Math.random() * list.length)] ?? null;
}

// ─── Thread settings helpers ──────────────────────────────────────────────────

async function readSettings(
  db: AppCtx['db'],
  threadID: string,
): Promise<{ enabled: boolean; interval: number }> {
  try {
    const threadColl = db.threads.collection(threadID);
    if (await threadColl.isCollectionExist(SETTINGS_COLLECTION)) {
      const s = await threadColl.getCollection(SETTINGS_COLLECTION);
      const enabled = ((await s.get('enabled')) as boolean | undefined) ?? true;
      const interval =
        ((await s.get('interval')) as number | undefined) ?? DEFAULT_INTERVAL;
      return { enabled, interval };
    }
  } catch {}
  return { enabled: true, interval: DEFAULT_INTERVAL };
}

async function writeSettings(
  db: AppCtx['db'],
  threadID: string,
  patch: Partial<{ enabled: boolean; interval: number }>,
): Promise<void> {
  const threadColl = db.threads.collection(threadID);
  if (!(await threadColl.isCollectionExist(SETTINGS_COLLECTION))) {
    await threadColl.createCollection(SETTINGS_COLLECTION);
  }
  const s = await threadColl.getCollection(SETTINGS_COLLECTION);
  if (patch.enabled !== undefined) await s.set('enabled', patch.enabled);
  if (patch.interval !== undefined) await s.set('interval', patch.interval);
}

// ─── Passive handler ──────────────────────────────────────────────────────────

export const onChat = async ({ event, db, chat, native }: AppCtx): Promise<void> => {
  const threadID = event['threadID'] as string | undefined;
  const senderID = event['senderID'] as string | undefined;
  if (!threadID || !senderID) return;

  try {
    const { enabled, interval } = await readSettings(db, threadID);
    if (!enabled) return;

    const count = (msgCounter.get(threadID) ?? 0) + 1;

    if (count < interval) {
      msgCounter.set(threadID, count);
      return;
    }

    // Threshold reached — reset counter and schedule the meme
    msgCounter.set(threadID, 0);

    const memeList = await fetchMemeList();
    const url = randomMemeUrl(memeList);
    if (!url) return;

    // Wait before sending so we never visually overlap with a rankup card
    // that may have fired on this same message.
    await new Promise<void>((res) => setTimeout(res, SEND_DELAY_MS));

    await chat.replyMessage({
      attachment_url: [{ url, name: 'meme.jpg' }],
    });
  } catch {
    // Never disrupt normal chat flow
  }
};

// ─── Command handler ──────────────────────────────────────────────────────────

export const onCommand = async ({
  chat,
  args,
  event,
  db,
  prefix,
}: AppCtx): Promise<void> => {
  const threadID = event['threadID'] as string | undefined;
  if (!threadID) {
    await chat.replyMessage({ message: '❌ This command can only be used in a thread.' });
    return;
  }

  const sub = args[0]?.toLowerCase();
  const pfx = prefix ?? '';

  // ── on ───────────────────────────────────────────────────────────────────
  if (sub === 'on') {
    await writeSettings(db, threadID, { enabled: true });
    msgCounter.set(threadID, 0);
    const { interval } = await readSettings(db, threadID);
    await chat.replyMessage({
      message: `✅ Auto-meme enabled! A meme will be sent every ${interval} messages in this thread.`,
    });
    return;
  }

  // ── off ──────────────────────────────────────────────────────────────────
  if (sub === 'off') {
    await writeSettings(db, threadID, { enabled: false });
    await chat.replyMessage({ message: '🔕 Auto-meme disabled for this thread.' });
    return;
  }

  // ── interval <n> ─────────────────────────────────────────────────────────
  if (sub === 'interval') {
    const n = parseInt(args[1] ?? '', 10);
    if (isNaN(n) || n < 1 || n > 500) {
      await chat.replyMessage({
        message: `❌ Invalid interval. Usage: ${pfx}automeme interval <1–500>`,
      });
      return;
    }
    await writeSettings(db, threadID, { interval: n });
    msgCounter.set(threadID, 0);
    await chat.replyMessage({
      message: `✅ Auto-meme interval set to every ${n} messages.`,
    });
    return;
  }

  // ── status (default) ─────────────────────────────────────────────────────
  const { enabled, interval } = await readSettings(db, threadID);
  const current = msgCounter.get(threadID) ?? 0;
  await chat.replyMessage({
    style: MessageStyle.TEXT,
    message: [
      `🖼️ Auto-meme status for this thread:`,
      `• Status   : ${enabled ? '✅ On' : '🔕 Off'}`,
      `• Interval : every ${interval} messages`,
      `• Progress : ${current}/${interval} messages since last meme`,
      ``,
      `Usage: ${pfx}automeme on | off | interval <n> | status`,
    ].join('\n'),
  });
};
