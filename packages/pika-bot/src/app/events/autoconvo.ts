/**
 * AutoConvo — Message Interceptor (Event Handler)
 *
 * Listens to every incoming message on every supported platform.
 * Handles three scenarios:
 *
 *   1. Admin/Bot-Admin stop phrase ("ruk ja", "band kar", "stop") → war mode OFF
 *   2. Target user "sorry" / "maafi" → bot ek ek karke saare bheje gaye messages
 *      unsend karta hai, phir war mode OFF
 *   3. Non-admin uses an offensive keyword
 *      → war mode ON, interval starts, immediate response
 *
 * Admin (Bot Admin / Bot Owner) ko FULL IMMUNITY hai — unki gaali se war mode
 * kabhi trigger nahi hoga, chahe woh bot ka naam lein ya reply karein.
 *
 * Credit: SHANKAR SIR concept | Adapted by Prince Malhotra
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { AppCtx } from '@/engine/types/controller.types.js';
import type { EventConfig } from '@/engine/types/module-config.types.js';
import {
  autoConvoState,
  autoConvoKey,
  stopAutoConvo,
} from '@/app/lib/autoconvo-state.lib.js';
import { addToWarzone } from '@/app/lib/warzone-registry.lib.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';

// ── Config ────────────────────────────────────────────────────────────────────

export const config: EventConfig = {
  name: 'autoconvo',
  eventType: ['message', 'message_reply'],
  version: '1.0.0',
  author: 'Prince Malhotra',
  description:
    'AutoConvo war mode — bot ko gaali dene par automatic defend karta hai. Sorry bolne par sab messages unsend. Admin ko immunity hai.',
};

// ── Interval between periodic gali messages (ms) ─────────────────────────────
const INTERVAL_MS = 12_000;

// ── Delay between each unsend when sorry is said (ms) ────────────────────────
const UNSEND_DELAY_MS = 1_000;

// ── Offensive keywords that trigger war mode ──────────────────────────────────
const OFFENSIVE_KEYWORDS = [
  // Full forms
  'tmkc', 'behenchod', 'madarchod', 'bhenchod', 'lode', 'chudai', 'bhosda',
  'chut', 'bahanchod', 'jhantu', 'boxdi', 'laude', 'hijda', 'hijde',
  'chhakka', 'chakka', 'madharchod', 'bahenchod', 'gaandu', 'gandu',
  'bhosdike', 'bhosdika', 'randi', 'harami', 'saala', 'saali', 'kutta', 'kutti',
  'bklod', 'chutiya', 'chutiye', 'maderchod', 'teri-ma', 'teri ma',
  'lawde', 'lund', 'lavde', 'lavda', 'loda', 'madar', 'bhosdi',
  'gaand', 'gand', 'tatti', 'muth', 'jhant', 'jhatu', 'jhanttu',
  'bsdk', 'bhsdk', 'mkc', 'bkc', 'lndk', 'mnc',
  // Short/slang forms — use contains check (no word boundary needed)
  'bc', 'mc', 'bkl',
  // Use negative lookbehind/lookahead so "abc" doesn't false-match "bc",
  // but "bc hai" / "sala bc" / "bc!" all correctly trigger war mode.
].map((kw) => new RegExp(`(?<![a-z])${kw}(?![a-z])`, 'i'));

// ── Words user must say to stop war mode ─────────────────────────────────────
const SORRY_PHRASES = [
  'sorry bot', 'sorry pika', 'pika sorry', 'bot sorry',
  'maaf karo', 'maafi', 'sorry', 'maaf kar',
];

// ── Admin stop phrases ────────────────────────────────────────────────────────
const ADMIN_STOP_PHRASES = [
  'ruk ja', 'ruk jaa', 'band kar', 'ruk', 'stop', 'chup kar', 'chup',
];

// ── Load gali responses ───────────────────────────────────────────────────────

function findGaliFile(): string {
  const candidates: string[] = [];
  try {
    candidates.push(
      fileURLToPath(new URL('../data/autoconvo-gali.txt', import.meta.url)),
    );
  } catch { /* non-file URL in tsx watch mode — skip */ }
  candidates.push(path.join(process.cwd(), 'src/app/data/autoconvo-gali.txt'));
  candidates.push(
    path.join(process.cwd(), 'packages/pika-bot/src/app/data/autoconvo-gali.txt'),
  );
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[1] ?? 'autoconvo-gali.txt';
}

const GALI_FILE = findGaliFile();

function loadGalis(): string[] {
  try {
    return fs.readFileSync(GALI_FILE, 'utf-8').split('\n').map((l) => l.trim()).filter(Boolean);
  } catch {
    return [
      'Aukaat mein reh! {name} "sorry bot" bol jaldi! 😏',
      'Abbe {name}! Tujhe tameez nahi kya? Maafi maang! 🔥',
    ];
  }
}

const GALIS: string[] = loadGalis();

function randomGali(name: string): string {
  const raw = GALIS[Math.floor(Math.random() * GALIS.length)] ?? 'Aukaat mein reh! 😏';
  return raw.replace(/\{name\}/g, name);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function hasOffensiveWord(text: string): boolean {
  return OFFENSIVE_KEYWORDS.some((r) => r.test(text));
}

function hasSorryPhrase(text: string): boolean {
  const lower = text.toLowerCase().trim();
  return SORRY_PHRASES.some((p) => lower === p || lower.includes(p));
}

function hasAdminStopPhrase(text: string): boolean {
  const lower = text.toLowerCase().trim();
  return ADMIN_STOP_PHRASES.some((p) => lower === p || lower.includes(p));
}

/** Wait for `ms` milliseconds. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Unsend all messages the bot sent during war mode, one by one with a delay.
 * Errors per message are silently swallowed so a single failure doesn't stop the rest.
 */
async function unsendAllBotMessages(
  api: AppCtx['api'],
  messageIDs: string[],
): Promise<void> {
  for (const msgId of messageIDs) {
    await api.unsendMessage(msgId).catch(() => {});
    await sleep(UNSEND_DELAY_MS);
  }
}

// ── Main event handler ────────────────────────────────────────────────────────

export const onEvent = async ({
  api,
  chat,
  event,
  bot,
  user,
  native,
}: AppCtx): Promise<void> => {
  try {
    const { sessionId, userId } = native;
    if (!sessionId || !userId) return;

    const senderID = (event['senderID'] as string | undefined) ?? '';
    const threadID = (event['threadID'] as string | undefined) ?? '';
    // e2ee bridge sends field as 'message'; legacy fca sends 'body' — try both
    const body = ((event['body'] ?? event['message']) as string | undefined) ?? '';
    if (!senderID || !threadID || !body.trim()) return;

    // Ignore the bot's own messages
    const botId = await bot.getID().catch(() => '');
    if (senderID === botId) return;

    const platform = native.platform;
    const key = autoConvoKey(sessionId);
    const entry = autoConvoState.get(key);

    // Check if sender is a bot admin — admins always get full immunity
    const senderIsAdmin = await isBotAdmin(
      userId as string,
      platform,
      sessionId,
      senderID,
    ).catch(() => false);

    // ── 1. Admin stop phrase → force stop war ─────────────────────────────
    if (entry && senderIsAdmin && hasAdminStopPhrase(body)) {
      const targetName = await user.getName(entry.targetUID).catch(() => 'User');
      stopAutoConvo(sessionId, platform);
      await chat.replyMessage({
        message: `✅ Theek hai boss! ${targetName} ko is baar maaf kar diya. 😏`,
      });
      return;
    }

    // ── 2. Target user says sorry → unsend all bot messages, then stop war ─
    if (entry && senderID === entry.targetUID && threadID === entry.threadID) {
      if (hasSorryPhrase(body)) {
        // Snapshot the IDs and stop the interval immediately so no new
        // messages are sent while we're unsending the old ones.
        const idsToUnsend = [...entry.sentMessageIDs];
        stopAutoConvo(sessionId, platform);

        // Tell the user we're cleaning up first
        await chat.replyMessage({
          message: `✅ Chalo maaf kiya! Ab jo bhi bola tha sab delete karta hun... 🗑️`,
        });

        // Unsend one by one in reverse order (latest first feels natural)
        await unsendAllBotMessages(api, idsToUnsend.reverse());

        return;
      }

      // Target sent another message (not sorry) → immediate retaliation
      const name = await user.getName(senderID).catch(() => 'Bhai');
      const galiMsg = `@${name} ${randomGali(name)}`;
      const sentId = await api.sendMessage(galiMsg, threadID).catch(() => undefined);
      if (sentId) {
        const currentEntry = autoConvoState.get(key);
        currentEntry?.sentMessageIDs.push(sentId);
      }
      return;
    }

    // ── 3. Auto-trigger: any non-admin offensive message ───────────────────
    if (!entry && !senderIsAdmin) {
      const isOffensive = hasOffensiveWord(body);

      if (isOffensive) {
        const name = await user.getName(senderID).catch(() => 'Bhai');

        const capturedThreadID = threadID;
        const capturedKey = key;

        // Build send function — captures the live api + threadID at activation time
        const sendFn = async (
          msg: string,
          _uid: string,
          uname: string,
        ): Promise<void> => {
          await api
            .sendMessage(`@${uname} ${msg}`, capturedThreadID)
            .catch(() => {});
        };

        const newEntry = {
          targetUID: senderID,
          threadID,
          intervalId: null as ReturnType<typeof setInterval> | null,
          sendFn,
          sentMessageIDs: [] as string[],
        };
        autoConvoState.set(key, newEntry);

        // Block target from ALL commands — only autoconvo event handler will respond
        addToWarzone(sessionId, senderID, platform);

        // Immediate war declaration — save its message ID
        const warDeclMsg =
          `⚠️ War mode ON! @${name} ab tu phase. ` +
          `"sorry bot" bol ke maafi maang, warna bolta rahunga. 😈`;
        const warMsgId = await api
          .sendMessage(warDeclMsg, threadID)
          .catch(() => undefined);
        if (warMsgId) newEntry.sentMessageIDs.push(warMsgId);

        // Periodic message interval — save each message ID
        const intervalId = setInterval(async () => {
          const currentEntry = autoConvoState.get(capturedKey);
          if (!currentEntry) return;
          try {
            const latestName = await user.getName(senderID).catch(() => name);
            const gali = randomGali(latestName);
            const periodicMsgId = await api
              .sendMessage(`@${latestName} ${gali}`, capturedThreadID)
              .catch(() => undefined);
            if (periodicMsgId) currentEntry.sentMessageIDs.push(periodicMsgId);
          } catch { /* fire-and-forget */ }
        }, INTERVAL_MS);

        // Store interval ID in the state entry
        newEntry.intervalId = intervalId;
      }
    }
  } catch {
    // AutoConvo handler is fire-and-forget — never crash the main pipeline
  }
};
