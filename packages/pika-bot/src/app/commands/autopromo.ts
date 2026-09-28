/**
 * autopromo — Auto Promo Broadcaster
 *
 * Meme sender ki tarah kaam karta hai lekin bahut slow — default har 30 messages
 * ke baad ek baar fire karta hai. Ek stylish promo message bhejtaa hai jisme
 * bot ki image bhi hoti hai aur bataata hai ki kaise apna khud ka bot setup karein.
 *
 * Telegram link bhi include hota hai developer se contact karne ke liye.
 *
 * onChat   — passive counter; threshold pe promo bhejta hai
 * onCommand — /autopromo on | off | interval <n> | status
 *
 * Thread settings: db.threads.collection(threadID) → "autopromo_settings"
 *   { enabled: boolean, interval: number }
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { OptionType } from '@/engine/modules/command/command-option.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Default: promo har 20 messages ke baad. */
const DEFAULT_INTERVAL = 20;

/** Delay before sending so it never overlaps with other auto-sends. */
const SEND_DELAY_MS = 8000;

const SETTINGS_COLLECTION = 'autopromo_settings';

// ─── Promo image URL builder ───────────────────────────────────────────────────
//
// Production (Render): BETTER_AUTH_URL = https://dev-prince-e2ee-i2w1.onrender.com
//   → image served at /promo-banner.png from the built web dist static folder.
// Development (Replit): REPLIT_DEV_DOMAIN gives the public tunnel domain.
// Fallback: text-only promo (no image).

function getPromoImageUrl(): string | null {
  const base =
    process.env['BETTER_AUTH_URL'] ??
    (process.env['REPLIT_DEV_DOMAIN']
      ? `https://${process.env['REPLIT_DEV_DOMAIN']}`
      : null);
  if (!base) return null;
  return `${base.replace(/\/$/, '')}/promo-banner.png`;
}

// ─── Promo message variants ────────────────────────────────────────────────────
//
// Multiple versions taaki repeat na lage. Random pick on each send.

const V1 = [
  '\u2554\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2557',
  '\u2551   \uD83E\uDD16  P I K A  B O T  \uD83E\uDD16       \u2551',
  '\u2551   Built by Prince Malhotra    \u2551',
  '\u255A\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u255D',
  '',
  '\u2728 *Apna khud ka Personal AI Bot banana chahte ho?*',
  '',
  'Sirf ek Google search door ho \u2014',
  '\uD83D\uDD0D *"pika bot prince"*  \u2192  first result kholo',
  '',
  '\u27A1\uFE0F  Sign up karo \u2014 completely FREE',
  '\u27A1\uFE0F  Apna bot token connect karo',
  '\u27A1\uFE0F  Apne group mein set karo aur enjoy karo!',
  '',
  '\uD83C\uDF10 *Supported Platforms:*',
  '   \uD83D\uDCAC Facebook Messenger',
  '   \uD83D\uDCE2 Facebook Page',
  '   \u2708\uFE0F  Telegram',
  '   \uD83C\uDFAE Discord',
  '',
  '\uD83E\uDDE0 *Features:*',
  '   \u2022 369+ ready-to-use commands',
  '   \u2022 AI Chat (Groq & Gemini powered)',
  '   \u2022 Auto Meme \u2022 Quiz \u2022 Music & more',
  '   \u2022 Multi-instance \u2014 ek saath sab jagah!',
  '',
  '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
  '\uD83D\uDC51 *Developer \u2014 Prince Malhotra*',
  '\uD83D\uDCF2 Updates \u2022 Feedback \u2022 New Commands:',
  '   *t.me/DevPrince7295*',
  '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
  '_PIKA \u2014 Write once. Deploy everywhere._',
].join('\n');

const V2 = [
  '\uD83C\uDF1F\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\uD83C\uDF1F',
  '     \u26A1  PIKA BOT \u2014 Prince Edition  \u26A1',
  '\uD83C\uDF1F\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\uD83C\uDF1F',
  '',
  '\uD83E\uDD14 *"Kaash mera bhi aisa bot hota..."*',
  '',
  'Bhai/Behen \u2014 AB POSSIBLE HAI! \uD83C\uDF89',
  'Aur woh bhi BILKUL FREE!',
  '',
  '\uD83D\uDCF1 Google karo: *"pika bot prince"*',
  '\uD83D\uDC46 Pehla result open karo',
  '\uD83D\uDD10 Account banao',
  '\uD83E\uDD16 Bot connect karo aur sab enjoy karo!',
  '',
  '\uD83C\uDFAF *Kya milega tumhe?*',
  '  \u2705 369+ ready commands \u2014 seedha use karo',
  '  \u2705 AI Chat \u2014 Groq + Gemini dono',
  '  \u2705 Facebook, Telegram, Discord \u2014 sab ek jagah',
  '  \u2705 Custom prefix, admins, persona',
  '  \u2705 Auto Meme, Quiz, Music, Games & much more!',
  '',
  '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
  '\uD83D\uDEE0\uFE0F  *Made with \u2764\uFE0F by Prince Malhotra*',
  '',
  '\uD83D\uDCA1 Feedback dena hai? Naya command chahiye?',
  '   Bug mila? Seedha baat karo developer se:',
  '',
  '\uD83D\uDCE9 *t.me/DevPrince7295*',
  '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
  '_PIKA \u2014 Tumhara apna AI dost \uD83E\uDD16_',
].join('\n');

const V3 = [
  '\uD83D\uDD25\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\uD83D\uDD25',
  '          \uD83E\uDD16  PIKA BOT  \uD83E\uDD16',
  '       *by Prince Malhotra*',
  '\uD83D\uDD25\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\uD83D\uDD25',
  '',
  'Yahi bot jo is waqt tumse baat kar raha hai \u2014',
  '*tum bhi apne group mein laga sakte ho!* \uD83D\uDCAA',
  '',
  'Koi coding nahi. Koi payment nahi.',
  'Sirf 5 minutes ka setup!',
  '',
  '\uD83D\uDE80 *Step 1* \u2192 Google: *"pika bot prince"*',
  '\uD83D\uDE80 *Step 2* \u2192 First link open karo',
  '\uD83D\uDE80 *Step 3* \u2192 Free account banao',
  '\uD83D\uDE80 *Step 4* \u2192 Apna bot token add karo',
  '\uD83D\uDE80 *Step 5* \u2192 Bot apne group mein daal do',
  '\uD83C\uDF8A *Step 6* \u2192 ENJOY!',
  '',
  '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
  '\uD83D\uDC51 *Developer: Prince Malhotra*',
  '   India \uD83C\uDDEE\uD83C\uDDF3 \u2014 Building bots since day one',
  '',
  '\uD83D\uDCF2 *Telegram \u2014 Direct Contact:*',
  '   *t.me/DevPrince7295*',
  '   _(Updates \u2022 Feedback \u2022 New Commands)_',
  '\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501\u2501',
  '_PIKA \u2014 Built by one, used by many_ \uD83C\uDF0D',
].join('\n');

const PROMO_VARIANTS: string[] = [V1, V2, V3];

function randomPromo(): string {
  return PROMO_VARIANTS[Math.floor(Math.random() * PROMO_VARIANTS.length)]!;
}

// ─── Module Config ────────────────────────────────────────────────────────────

export const config: CommandConfig = {
  name: 'autopromo',
  aliases: ['autopromo', 'promo'] as string[],
  version: '1.0.0',
  role: Role.THREAD_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Auto-sends a Pika Bot promo every N messages (default 30). on/off/interval/status.',
  category: 'Bot Admin',
  usage: 'on | off | interval <number> | status',
  cooldown: 5,
  hasPrefix: true,
  options: [
    {
      type: OptionType.string,
      name: 'action',
      description: 'on | off | interval <n> | status',
      required: false,
    },
  ],
};

// ─── In-memory stores ─────────────────────────────────────────────────────────

/** Message counter per thread — resets after each promo send. */
const msgCounter = new Map<string, number>();

// ─── Thread settings helpers ──────────────────────────────────────────────────

async function readSettings(
  db: AppCtx['db'],
  threadID: string,
): Promise<{ enabled: boolean; interval: number }> {
  try {
    const coll = db.threads.collection(threadID);
    if (await coll.isCollectionExist(SETTINGS_COLLECTION)) {
      const s = await coll.getCollection(SETTINGS_COLLECTION);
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
  const coll = db.threads.collection(threadID);
  if (!(await coll.isCollectionExist(SETTINGS_COLLECTION))) {
    await coll.createCollection(SETTINGS_COLLECTION);
  }
  const s = await coll.getCollection(SETTINGS_COLLECTION);
  if (patch.enabled !== undefined) await s.set('enabled', patch.enabled);
  if (patch.interval !== undefined) await s.set('interval', patch.interval);
}

// ─── Passive handler ──────────────────────────────────────────────────────────

export const onChat = async ({ event, db, chat }: AppCtx): Promise<void> => {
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

    // Threshold hit — reset and fire after a delay
    msgCounter.set(threadID, 0);

    await new Promise<void>((res) => setTimeout(res, SEND_DELAY_MS));

    const promoText = randomPromo();
    const imageUrl = getPromoImageUrl();

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: promoText,
      ...(imageUrl
        ? { attachment_url: [{ url: imageUrl, name: 'pika-promo.png' }] }
        : {}),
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
    await chat.replyMessage({
      message: '❌ This command can only be used in a thread.',
    });
    return;
  }

  const sub = args[0]?.toLowerCase();
  const pfx = prefix ?? '';

  if (sub === 'on') {
    await writeSettings(db, threadID, { enabled: true });
    msgCounter.set(threadID, 0);
    const { interval } = await readSettings(db, threadID);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `✅ Auto-promo enabled! Pika Bot promo har **${interval} messages** ke baad aayega is thread mein.`,
    });
    return;
  }

  if (sub === 'off') {
    await writeSettings(db, threadID, { enabled: false });
    await chat.replyMessage({
      message: '🔕 Auto-promo is thread mein band kar diya gaya.',
    });
    return;
  }

  if (sub === 'interval') {
    const n = parseInt(args[1] ?? '', 10);
    if (isNaN(n) || n < 5 || n > 1000) {
      await chat.replyMessage({
        message: `❌ Invalid interval. Usage: ${pfx}autopromo interval <5–1000>`,
      });
      return;
    }
    await writeSettings(db, threadID, { interval: n });
    msgCounter.set(threadID, 0);
    await chat.replyMessage({
      message: `✅ Auto-promo interval set: har **${n} messages** ke baad.`,
    });
    return;
  }

  // Default: status
  const { enabled, interval } = await readSettings(db, threadID);
  const current = msgCounter.get(threadID) ?? 0;
  const imageUrl = getPromoImageUrl();
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: [
      `📢 **Auto-promo status — is thread ke liye:**`,
      `• Status   : ${enabled ? '✅ On' : '🔕 Off'}`,
      `• Interval : har ${interval} messages ke baad`,
      `• Progress : ${current}/${interval} messages since last promo`,
      `• Image    : ${imageUrl ? '✅ Available' : '⚠️ Text-only (server URL not set)'}`,
      ``,
      `Usage: ${pfx}autopromo on | off | interval <n> | status`,
    ].join('\n'),
  });
};
