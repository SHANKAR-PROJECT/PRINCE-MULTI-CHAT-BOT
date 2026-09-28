/**
 * War Mode — Message Interceptor (Global)
 *
 * Listens to every incoming message and reply across ALL threads/inbox.
 * If war mode is active for the session and the sender matches any war target,
 * bot fires back a random roast (optionally translated).
 *
 * War is GLOBAL per session — it fires wherever the target sends a message,
 * not just the thread where war was enabled.
 *
 * Roast lines are loaded from src/app/data/war-roasts.txt — one line per roast.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AppCtx } from '@/engine/types/controller.types.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import { getWarEntry } from '@/app/lib/war-state.lib.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';
import { isSystemAdmin } from '@/engine/repos/system-admin.repo.js';
import axios from 'axios';

export const config: EventConfig = {
  name: 'war',
  eventType: ['message', 'message_reply'],
  version: '2.0.0',
  author: 'Prince Malhotra',
  description: 'War mode — auto-roast replies when any war-targeted UID sends any message (global).',
};

// ── Load roasts from txt file at module initialisation ────────────────────────

function findRoastFile(): string {
  const candidates: string[] = [];

  try {
    candidates.push(fileURLToPath(new URL('../data/war-roasts.txt', import.meta.url)));
  } catch {
    // import.meta.url is not a file: URL — skip
  }

  candidates.push(path.join(process.cwd(), 'src/app/data/war-roasts.txt'));
  candidates.push(path.join(process.cwd(), 'packages/pika-bot/src/app/data/war-roasts.txt'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }

  return candidates[1] ?? 'war-roasts.txt';
}

const ROAST_FILE = findRoastFile();

function loadRoasts(): string[] {
  try {
    return fs
      .readFileSync(ROAST_FILE, 'utf-8')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return ['Aukaat mein reh! 😒'];
  }
}

const ROASTS: string[] = loadRoasts();

function randomRoast(): string {
  return ROASTS[Math.floor(Math.random() * ROASTS.length)]!;
}

async function translateText(text: string, lang: string): Promise<string> {
  // Empty lang or 'hi' means no translation needed — roasts are already in Hindi
  if (!lang || lang.toLowerCase() === 'hi') return text;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(text)}`;
    const res = await axios.get<any[]>(url, { timeout: 8000 });
    let out = '';
    (res.data[0] as any[]).forEach((item: any) => {
      if (item[0]) out += item[0];
    });
    return out || text;
  } catch {
    // Translation failed — return original Hindi text
    return text;
  }
}

export const onEvent = async ({ event, chat, bot, native, user }: AppCtx) => {
  try {
    const { sessionId, userId: sessionUserId, platform } = native;
    if (!sessionId) return;

    const senderID = (event['senderID'] as string | undefined) ?? '';
    const threadID = (event['threadID'] as string | undefined) ?? '';
    if (!senderID || !threadID) return;

    // Ignore the bot's own messages
    const botId = await bot.getID().catch(() => '');
    if (senderID === botId) return;

    // Global lookup — war fires in ANY thread/inbox, not just where it was enabled
    const entry = getWarEntry(sessionId, senderID, platform);
    if (!entry) return;

    // Never send gali to bot admins or system admins even if their own UID is
    // in the war state (e.g. admin accidentally targeted themselves for testing).
    const isSysAdmin = await isSystemAdmin(senderID).catch(() => false);
    if (isSysAdmin) return;
    if (sessionUserId) {
      const isAdmin = await isBotAdmin(
        sessionUserId,
        platform,
        sessionId,
        senderID,
      ).catch(() => false);
      if (isAdmin) return;
    }

    const rawRoast = randomRoast();

    // Try to get the target's name for personalisation
    const name = await user.getName(senderID).catch(() => 'Bhai');
    const personalised = rawRoast.replace(/\{name\}/g, name);

    // Translate only if an explicit non-Hindi language was specified
    const translated = await translateText(personalised, entry.lang);

    await chat.replyMessage({
      message: `@${name} ${translated}`,
    });
  } catch {
    // War handler is fire-and-forget — never let it surface or crash the main pipeline
  }
};
