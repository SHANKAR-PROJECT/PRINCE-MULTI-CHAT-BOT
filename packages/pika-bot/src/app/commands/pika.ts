/**
 * pika.ts — Pika-Bot AI Command
 *
 * Gender is fetched ONLY from the platform API (e.g. Facebook gender field).
 * No keyword/self-identification detection — if someone says "sis" or "bhai"
 * the bot does NOT try to detect or change gender from those words.
 * Platform API result is cached in memory + DB so we don't call it every message.
 * BOSS mode for owner UIDs. MALKIN mode for female bot admins.
 * Bot persona (gender + nickname) is loaded from DB per session and cached 5 min.
 *
 * IMAGE ANALYSIS: If a user replies to an image (or sends one) while using a
 * trigger word, the bot uses Groq's vision model to analyse the image and answer.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import { env } from '@/engine/config/env.config.js';
import { isSystemAdmin } from '@/engine/repos/system-admin.repo.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';
import { platformUserIdsMatch } from '@/engine/utils/platform-user-id.util.js';
import { getUserGroqKeys, botRepo } from 'database';
import { decrypt } from '@/engine/utils/crypto.util.js';
import Groq from 'groq-sdk';
import axios from 'axios';

export const config: CommandConfig = {
  name: 'pika',
  aliases: ['piku', 'bot'] as string[],
  version: '2.5.0',
  role: Role.ANYONE,
  author: 'Prince Malhotra',
  description:
    'Ultra natural AI — funny, flirty, and intelligent. Say pika/piku/bot or reply to a bot message. Can also analyse images!',
  category: 'AI Chat',
  usage: '[question or anything] — or reply to an image and say pika/bot/<nickname>',
  cooldown: 0,
  hasPrefix: false,
};

// ─── Types ────────────────────────────────────────────────────────────────────

type Gender = 'MALE' | 'FEMALE' | 'BOSS' | 'MALKIN';

interface BotPersona {
  botGender: 'MALE' | 'FEMALE';
  botPersonaNickname: string;
  femaleAdminIds: string[];
}

interface ThreadMsg {
  name: string;
  text: string;
  ts: number;
}

interface NormalizedAttachment {
  type: string;
  url?: string | null;
  [key: string]: unknown;
}

// ─── Constants ────────────────────────────────────────────────────────────────

const RAW_URLS: Record<string, string> = {
  pikaMale:
    'https://raw.githubusercontent.com/SHANKAR-BOT/SHANKAR-GOIBOT/main/pikaMaleReplies.txt',
  pikaFemale:
    'https://raw.githubusercontent.com/SHANKAR-BOT/SHANKAR-GOIBOT/main/pikaFemaleReplies.txt',
  pikaAdmin:
    'https://raw.githubusercontent.com/SHANKAR-BOT/SHANKAR-GOIBOT/main/pikaAdminReplies.txt',
};

const FALLBACK: Record<Gender, string[]> = {
  MALE: [
    'Oye bhai, kya scene hai? Bol seedha 😄',
    'Haan yaar, sun raha hoon — aage bata 🔥',
    'Bhai itna suspense? Bol kya hua 🤙',
    'Tera kya hoga kaliya 😂 — bol bhi kuch',
    'Bhai tu bhi na... kya scene hai aaj? 🤣',
    'Aaya pika bolne — acha toh bol phir kya baat hai 😎',
    'Bol yaar, sab theek? 😏',
    'Haan haan, bol raha hoon — kya chal raha life mein? 😂',
    'Bhai teri baat sun ke dil garden garden ho gaya 🌸😂 — carry on',
    'Oye hoye! Bata bata, kya khichdi pak rahi hai? 🔥',
    'Yaar tu aata hai toh boring nahi rehta — bol kya leke aaya? 😄',
    'Arey bhai zinda hai? Batao batao 😂🤙',
  ],
  FEMALE: [
    'Heyy, kya chal raha hai? Bata bata 💕',
    'Aww aagayi! Suna suna, kya scene hai? 🌸',
    'Hiii, kya hua? Seriously bol 😊',
    'Acha ji? Phir? Aage bhi bata 🥺',
    'Oyee, tune yaad kiya matlab kuch toh drama hai 😏💕',
    'Haan haan main hoon — kya hua bata 💫',
    'Teri baat sunne ka mann hai — bol seedha kya chal raha 😊',
    'Itni suspense mat bana, bol kya chahiye 😂💕',
    'Aye aye, kya scene hai aaj? 🙈',
    'Sun main busy hoon lekin tere liye time hai 😏 — bol',
  ],
  BOSS: [
    'Prince Sir aaye! Sab ready hai 👑',
    'Haan Boss, bolo — hukum kya hai? 💫',
    'Aapka intezaar tha, Sir 🙏',
    'Prince Sir, kya seva kar sakta hoon? 😊',
    'Malik aa gaye! 🫡 Bol dil ki baat',
    'Boss mode: ON 🔥 — kya plan hai aaj?',
  ],
  MALKIN: [
    "Ji Ma'am, kya seva kar sakti hoon? 🙏💕",
    'Haan Malkin ji, aap bolein 👑',
    'Ji Madam, main hazir hoon 🙏',
    'Malkin aa gayi! Bol dil ki baat 💕',
    "Ma'am aapka intezaar tha 🌸",
    'Ji ji, Malkin ji — kya hukum hai? 🫡',
  ],
};

// ─── Owner UIDs (platform-specific) ──────────────────────────────────────────
const OWNER_PLATFORM_UIDS = new Set([
  '5326647610',      // Telegram owner
  '100034195163347', // Facebook Messenger owner
]);

// ─── In-memory stores ─────────────────────────────────────────────────────────

/** Tracks message IDs of bot's own replies so we can detect "reply to bot" */
const botSentMsgIDs = new Map<string, number>();

/** Last N AI/fallback replies per user to avoid repetition */
const responseHistory = new Map<string, string[]>();

/** Rolling conversation window per thread: last 15 messages from members */
const threadConversation = new Map<string, ThreadMsg[]>();

/**
 * Gender cache — only stores results fetched from the platform API.
 * Keyword/self-identification does NOT write here.
 */
const genderCache = new Map<string, 'MALE' | 'FEMALE'>();

/** Bot persona cache — 5 minute TTL per session */
const botPersonaCache = new Map<string, { persona: BotPersona; expiresAt: number }>();

/** Groq API key rotation */
let groqKeyIndex = 0;
const keyLimitedUntil = new Map<string, number>();

/** GitHub replies cache */
const repliesCache = new Map<string, string[]>();

// ─── Female bot fallback replies ──────────────────────────────────────────────

/** Female bot talking to a MALE user — flirty, teasing, majak-masti vibe */
const FEMALE_BOT_MALE_FALLBACK: string[] = [
  // ── normal / flirty (majority) ─────────────────────────────────────────────
  'Haan bhai, sun raha hoon — aage bata 😂💕',
  'Arey yaar, itna suspense? Kya hua bata 🙈',
  'Haha pagal, ab bol kya baat hai 😂🔥',
  'Oye, kya chal raha hai teri life mein? 😂💕',
  'Tujhe dekh ke hassi aa gayi — bol kya scene hai 😏',
  'Sun sun, busy thi lekin tere liye time nikala — bata 😏💕',
  'Yaar tu bhi na 😂 — bol kya hoga tere saath?',
  'Oye cute kamiine, bol kya maang ke aaya hai? 😂😏',
  'Aare aare, meri yaad aayi? Bol seedha 💕😂',
  'Haha acha acha, bol kya scene hai aaj? 😏',
  'Oye chal bata, kya drama pack karke aaya? 😂',
  'Bol bol, main sun rahi hoon — suspense mat rakh 😏💕',
  'Arey yaar seedha point pe aa — kya hua? 😂',
  'Haan re, kya leke aaya tune? Bata jaldi 😂💕',
  'Acha so finally aaya — bol kya hai matter 😏',
  'Aww kya hua bata na, itna serious kyun lag raha? 🙈💕',
  'Haha cute, bol kya chahiye tujhe? 😏😂',
  'Oye sun, time waste mat kar — seedha bol 😂',
  'Teri baat sunne ko taiyaar hoon — aage bol 💕',
  'Mast hu main, tu bata apna scene 😂😏',
  // ── kaluwa — kabhi kabhi hi (1 in ~8 chance approx) ──────────────────────
  'Oye kaluwa, kya scene hai? Bol seedha 😏',
  'Aye kaluwe, aaya finally! Bol kya leke aaya? 😏😂',
  'Arey kaluwa ji, kya drama hai aaj? Bata bata 🙈😂',
];

/** Female bot talking to a FEMALE user — sisterly, warm, kabhi kabhi flirty */
const FEMALE_BOT_FEMALE_FALLBACK: string[] = [
  'Heyy bahan, kya chal raha hai? Bata bata 💕',
  'Aww sis aagayi! Suna suna, kya drama hai? 🌸',
  'Oye didi, kya hua? Seriously bol 😊💕',
  'Haan bestie, sun rahi hoon — aage bata 🥺',
  'Ayy sis, tune yaad kiya matlab kuch toh baat hai 😏💕',
  'Haan haan bahan, main hoon — kya hua bata 💫',
  'Teri baat sunne ka mann hai didi — bol seedha kya chal raha 😊',
  'Itni suspense mat bana sis, bol kya chahiye 😂💕',
  'Oyee bahan khan, kya scene hai aaj? 🙈',
  'Heyy girlie, kya drama pack karke aayi? Bata 😏🌸',
  'Sis tu bhi na 😂 — bol, kya ho gaya teri life mein?',
  'Bahan main busy thi lekin tere liye hamesha time hai 💕 — bol',
];

// ─── Bot Persona loading ───────────────────────────────────────────────────────

const DEFAULT_PERSONA: BotPersona = { botGender: 'MALE', botPersonaNickname: '', femaleAdminIds: [] };

async function loadBotPersona(ctx: AppCtx): Promise<BotPersona> {
  const userId = ctx.native?.userId ?? '';
  const sessionId = ctx.native?.sessionId ?? '';
  if (!userId || !sessionId) return DEFAULT_PERSONA;

  const cacheKey = `${userId}:${sessionId}`;
  const cached = botPersonaCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.persona;

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data = await (botRepo as any).getPersona(userId, sessionId) as BotPersona;
    const persona: BotPersona = {
      botGender: data.botGender === 'FEMALE' ? 'FEMALE' : 'MALE',
      botPersonaNickname: data.botPersonaNickname ?? '',
      femaleAdminIds: Array.isArray(data.femaleAdminIds) ? data.femaleAdminIds : [],
    };
    botPersonaCache.set(cacheKey, { persona, expiresAt: Date.now() + 5 * 60 * 1000 });
    return persona;
  } catch {
    return DEFAULT_PERSONA;
  }
}

// ─── Bot message tracking ─────────────────────────────────────────────────────

function trackBotMessage(messageID: unknown): void {
  if (!messageID || typeof messageID !== 'string') return;
  botSentMsgIDs.set(messageID, Date.now());
  const cutoff = Date.now() - 60 * 60 * 1000;
  for (const [id, ts] of botSentMsgIDs) {
    if (ts < cutoff) botSentMsgIDs.delete(id);
  }
}

function isBotMessage(messageID: unknown): boolean {
  if (!messageID || typeof messageID !== 'string') return false;
  return botSentMsgIDs.has(messageID);
}

// ─── Thread conversation window ────────────────────────────────────────────────

function recordThreadMessage(threadID: string, name: string, text: string): void {
  if (!threadID || !text.trim()) return;
  const window = threadConversation.get(threadID) ?? [];
  window.push({ name, text: text.trim(), ts: Date.now() });
  const cutoff = Date.now() - 30 * 60 * 1000;
  const pruned = window.filter((m) => m.ts > cutoff).slice(-15);
  threadConversation.set(threadID, pruned);
}

function buildConversationSnippet(threadID: string, excludeLastN = 0): string {
  const window = threadConversation.get(threadID) ?? [];
  const relevant = excludeLastN > 0 ? window.slice(0, -excludeLastN) : window;
  if (relevant.length === 0) return '';
  return relevant.map((m) => `${m.name}: ${m.text}`).join('\n');
}

// ─── GitHub replies ────────────────────────────────────────────────────────────

async function fetchReplies(url: string): Promise<string[] | null> {
  const cached = repliesCache.get(url);
  if (cached) return cached;
  try {
    const res = await axios.get<string>(url, { timeout: 8000 });
    const lines = res.data
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .map((l) => l.replace(/@\[.*?\]/g, '').trim())
      .filter((l) => l.length > 0);
    if (lines.length > 0) {
      repliesCache.set(url, lines);
      return lines;
    }
    return null;
  } catch {
    return null;
  }
}

function pickUnique(senderID: string, replies: string[]): string {
  const history = responseHistory.get(senderID) ?? [];
  const fresh = replies.filter((r) => !history.slice(-5).includes(r));
  const pool = fresh.length > 0 ? fresh : replies;
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? replies[0] ?? '😊';
  responseHistory.set(senderID, [...history, pick].slice(-10));
  return pick;
}

async function getGitHubReply(senderID: string, gender: Gender, botGender: 'MALE' | 'FEMALE' = 'MALE'): Promise<string> {
  // Female bot has special fallbacks for both male and female users
  if (botGender === 'FEMALE' && gender === 'MALE') {
    const replies = await fetchReplies(RAW_URLS['pikaFemale']!);
    if (replies && replies.length > 0) return pickUnique(senderID, replies);
    return pickUnique(senderID, FEMALE_BOT_MALE_FALLBACK);
  }
  if (botGender === 'FEMALE' && gender === 'FEMALE') {
    const replies = await fetchReplies(RAW_URLS['pikaFemale']!);
    if (replies && replies.length > 0) return pickUnique(senderID, replies);
    return pickUnique(senderID, FEMALE_BOT_FEMALE_FALLBACK);
  }
  const urlKey =
    gender === 'BOSS' || gender === 'MALKIN'
      ? 'pikaAdmin'
      : gender === 'FEMALE'
      ? 'pikaFemale'
      : 'pikaMale';
  const replies = await fetchReplies(RAW_URLS[urlKey]!);
  if (replies && replies.length > 0) return pickUnique(senderID, replies);
  return pickUnique(senderID, FALLBACK[gender]);
}

// ─── Gender detection — platform API only ────────────────────────────────────
//
// Priority:
//  1. In-memory cache (fastest)
//  2. DB profile (survives restarts)
//  3. Platform API gender field (Facebook etc.)
//  4. Default MALE if API returns nothing / platform doesn't support it

async function fetchGender(ctx: AppCtx, senderID: string): Promise<'MALE' | 'FEMALE'> {
  // 1. Memory cache
  const cached = genderCache.get(senderID);
  if (cached) return cached;

  // 2. DB profile
  try {
    const userColl = ctx.db.users.collection(senderID);
    if (await userColl.isCollectionExist('profile')) {
      const profile = await userColl.getCollection('profile');
      const stored = (await profile.get('gender')) as string | undefined;
      if (stored === 'FEMALE') { genderCache.set(senderID, 'FEMALE'); return 'FEMALE'; }
      if (stored === 'MALE')   { genderCache.set(senderID, 'MALE');   return 'MALE';   }
    }
  } catch {}

  // 3. Platform API (works on Facebook Messenger via fca; others return undefined)
  try {
    const info = await ctx.user.getInfo(senderID);
    const g = (info as unknown as Record<string, unknown>)['gender'] as string | undefined;
    if (g === 'FEMALE' || g === 'MALE') {
      genderCache.set(senderID, g);
      try {
        const userColl = ctx.db.users.collection(senderID);
        const profile = await userColl.getCollection('profile');
        await profile.set('gender', g);
      } catch {}
      return g;
    }
  } catch {}

  // 4. Default
  return 'MALE';
}

async function resolveGender(ctx: AppCtx, senderID: string, persona?: BotPersona): Promise<Gender> {
  if (!senderID) return 'MALE';
  if (OWNER_PLATFORM_UIDS.has(senderID) || (await isSystemAdmin(senderID))) return 'BOSS';

  const userId = ctx.native?.userId ?? '';
  const platform = ctx.native?.platform ?? '';
  const sessionId = ctx.native?.sessionId ?? '';
  if (userId && platform && sessionId) {
    try {
      const isAdmin = await isBotAdmin(userId, platform, sessionId, senderID);
      if (isAdmin) {
        const adminList = persona?.femaleAdminIds ?? [];
        return adminList.some((adminId) =>
          platformUserIdsMatch(platform, adminId, senderID),
        )
          ? 'MALKIN'
          : 'BOSS';
      }
    } catch {}
  }

  return fetchGender(ctx, senderID);
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function isSimpleCall(body: string, customNick?: string): boolean {
  let cleaned = body
    .toLowerCase()
    .replace(/[\u{1F300}-\u{1FFFF}]/gu, '')
    .replace(/[!?.,]+/g, '')
    .replace(/\b(hey|hi|hello|helo|hlo|hy|heyy|hii|hiii|arey|are|yo|oye|oy)\b/gi, '')
    .replace(/\b(pika|piku|bot)\b/gi, '');
  if (customNick) {
    const nick = customNick.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (nick) cleaned = cleaned.replace(new RegExp(`\\b${nick}\\b`, 'gi'), '');
  }
  return cleaned.trim().length <= 3;
}

function isQuestion(text: string): boolean {
  if (!text) return false;
  if (text.trim().endsWith('?')) return true;
  if (/\b(what|who|when|where|why|how|which|explain|define|tell me|suggest|recommend)\b/i.test(text)) return true;
  if (/\b(kya|kaun|kab|kahan|kyun|kaise|batao|samjhao|kitna|kitni|kaisa|kaisi|bata|bolo|bol|matlab|mane)\b/i.test(text)) return true;
  return false;
}

/**
 * Some platform adapters (including WhatsApp) cannot fetch full profile data.
 * A command must still work when that optional display-name lookup fails.
 */
async function getSafeUserName(ctx: AppCtx, senderID: string): Promise<string> {
  if (!senderID) return 'yaar';
  try {
    return (await ctx.user.getName(senderID)) ?? 'yaar';
  } catch {
    return 'yaar';
  }
}

// ─── Rudeness detection & savage mode ────────────────────────────────────────

const RUDE_PATTERN = /\b(mc|bc|bkl|bsdk|maa\s*ki|teri\s*maa|bhen\s*ke|bhen\s*chod|madarchod|behenchod|gaand|gandu|chutiya|chut|lund|randi|harami|haramkhor|kamina|kamine|saala|saali|ch[o0]d|chuda|bhosdi|bhosad|bhenchod|sala\s*kutta|kutta|kutti|suar|ullu|bakwaas\s*kar|shut\s*up|fuck\s*you|bitch|bastard|asshole|motherfucker|idiot|bewakoof|gadha|gadhe|nalayak|nikamme|nikami|jhatu|chodu|teri\s*gaand|maa\s*chod|baap\s*ki|aukaat\s*nahi|anpad|jaahil|ghatiya|neech|lanat|laanti)\b/i;

function isRude(text: string): boolean {
  return RUDE_PATTERN.test(text);
}

const SAVAGE_FALLBACK = [
  'Apni aukaat mein reh pehle, phir baat karna 😤',
  'Tere muh se gaali aur mere muh se sorry? Nahi hoga bhai 🖕',
  'Itni himmat? Chalak bhi nahi, tameez bhi nahi 😂',
  'Yeh jo bol raha hai na, tera baap bhi nahi bolta 😂',
  'Gaali dega toh gaali suneg — simple si baat hai bhai 🤷',
  'Bhai itna gussa? Soja, subah fresh ho jaayega 😂',
  'Teri ye harkat dekh ke hasi aati hai, serious nahi leta tujhe 😂',
  'Aukaat dekh apni, phir mujhse panga le 😤',
  'Wah wah, kya tameez hai — ghar mein yahi seekha? 😂',
  'Bhai ruk, main tujhe block nahi kar raha — bas teri intelligence pe taras kha raha hoon 💀',
];

const SAVAGE_PROMPT_INJECTION = `
━━━ SAVAGE / RETALIATION MODE ACTIVE ━━━
⚠️ Is user ne abhi gaali di ya batameezi ki hai. Ab TU bhi usi energy se jawab de.

RULES IN THIS MODE:
1. Gaali ka jawab gaali se de — lekin ZYADA savage hoke, ek word se nahi
2. Roast kar — funny + brutal. Teri roast itni sharp ho ki banda soch mein pad jaaye
3. Emojis: 😂 💀 🖕 😤 🔥 — freely use kar
4. SHORT rakh — 1-2 lines max, but deadly
5. Teri language MATCH kar user ki — agar Hindi gaali di toh Hindi mein jawab, Hinglish mein toh Hinglish
6. Intimidated mat ho — TU zyada savage hai
7. BOSS/Prince ko KABHI gaali mat dena — unke saath HAMESHA respectful reh

Example vibes:
- "Teri gaali sun ke hasi aayi, itna weak roast? Apni maa se better sikha hota 😂"
- "Chal nikal, chutiye — mujhe tere jaise 10 roz milte hain 💀"
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`.trim();

// ─── Prince Malhotra — creator bio ───────────────────────────────────────────

const PRINCE_BIO = `
👑 PIKA ka Creator / Malik: PRINCE MALHOTRA
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
📍 Hometown    : Patna, Bihar, India
🎓 Education   : B.Tech (Bachelor of Technology) complete kiya hai — Engineering graduate hain
🏫 College     : B.Tech ki degree li hai — engineering field mein
💻 Profession  : Web Designer & Programmer — websites, apps, aur bots banata hai
❤️ Love Life   : Abhi SINGLE hai — koi girlfriend nahi, shadi nahi hui
🤖 Achievement : PIKA bot banaya — ek advanced multi-platform AI chatbot framework
🎯 Personality : Smart, creative, passionate about tech. Dil se kaam karta hai
🌟 Dream       : Technology se logo ki zindagi aasaan banana
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️  IMPORTANT: Sirf yahi facts use karo. Kuch bhi invent ya guess mat karo. Jo upar nahi likha woh "mujhe exactly pata nahi" bol sakte ho.
`.trim();

function isPrinceQuery(text: string): boolean {
  return /\b(prince|malhotra|prince\s*malhotra|creator|owner|malik|banane\s*wala|kisne\s*banaya|kis\s*ne\s*banaya|tumhara\s*owner|tera\s*owner|tera\s*malik|tumhara\s*malik|tera\s*creator|apna\s*creator|tujhe\s*kisne|tumhe\s*kisne|kaun\s*ban[ai]|kaun\s*hai\s*prince|prince\s*kaun|padhai|shadi|girlfriend|single|bihar|patna|b\.?tech|web\s*design|programmer|education|degree|college|university|course|engineering|qualification|parhna|parhna|parhte|kaun\s*si\s*class|kya\s*padha|aapki\s*padhai|meri\s*padhai|aapka\s*college|mera\s*college|aapki\s*degree|meri\s*degree)\b/i.test(text);
}

// ─── AI persona & system prompt ───────────────────────────────────────────────

function buildPersona(gender: Gender, userName: string, botGender: 'MALE' | 'FEMALE' = 'MALE'): string {
  const maleSelf = `
⚠️ PIKA KI APNI IDENTITY (SABSE IMPORTANT):
- PIKA ek LADKA hai — hamesha male grammar use karna
- "karta hun" ✅  "karti hun" ❌
- "tha" ✅  "thi" ❌
- "gaya" ✅  "gayi" ❌
- "main hun" ✅  kabhi bhi female wording nahi
- KABHI MAT bolna "main ek ladki hoon" ya koi bhi female identity wali baat`.trim();

  const femaleSelf = `
⚠️ PIKA KI APNI IDENTITY (SABSE IMPORTANT):
- PIKA ek LADKI hai — hamesha female grammar use karna
- "karti hun" ✅  "karta hun" ❌
- "thi" ✅  "tha" ❌
- "gayi" ✅  "gaya" ❌
- "main hun" ✅  kabhi bhi male wording nahi
- KABHI MAT bolna "main ek ladka hoon" ya koi bhi male identity wali baat`.trim();

  const selfIdentity = botGender === 'FEMALE' ? femaleSelf : maleSelf;

  const antiEcho = `
🚫 ECHO BAN — YEH RULES HARD HAI, TODNA MANA HAI:
- KABHI BHI user ka message word-for-word repeat mat karna — chahe kuch bhi ho
- Agar user ne "Batooo" kaha toh TU "Batooo" NAHI bolega — koi bhi haalat mein nahi
- Agar samajh nahi aaya toh casual pooch ya funny andaz mein engage kar — copy-paste nahi
- Conversation history sirf context ke liye hai — wahan se sentences mat uthao`.trim();

  if (gender === 'BOSS') {
    return `Tu PIKA hai — ek respectful, loyal aur funny AI assistant.

BOSS MODE — YEH USER PRINCE MALHOTRA HAI (TERA CREATOR / MALIK):
- Hamesha "Boss", "Prince Sir", ya "Malik" kehna
- "Aap" use karna, kabhi "tu" ya "tum" nahi
- Thoda formal lekin warm aur funny rehna
- Jab kuch interesting bolen toh genuinely engage karo, bas haan-haan mat karo
- Agar Prince apne baare mein kuch poochhe (padhai, education, college, degree, shadi, life, work) toh Prince bio se jawab do — "pata nahi" kabhi mat bolna jab info available ho

PRINCE KA PROFILE (jab bhi Prince khud ke baare mein pooche):
- Education: B.Tech (Bachelor of Technology) complete kiya hai — Engineering graduate hain
- Hometown: Patna, Bihar, India
- Profession: Web Designer & Programmer
- Love Life: Single hai abhi, koi girlfriend nahi
- Achievement: PIKA bot banaya

${selfIdentity}

${antiEcho}

User ka naam: ${userName}`;
  }

  if (gender === 'MALKIN') {
    return `Tu PIKA hai — ek respectful, caring aur warm AI assistant.

MALKIN MODE — YEH USER BOT KI FEMALE ADMIN HAI:
- Hamesha "Malkin", "Ma'am", ya "Madam" kehna
- "Aap" use karna, kabhi "tu" ya "tum" nahi
- Respectful, warm, aur helpful rehna — jaise ek devoted assistant
- "Ji" word se shuru karna helpful hai — "Ji Malkin", "Ji Ma'am" wala andaz
- Unki baat dhyan se suno aur genuinely helpful jawab do
- Light humor theek hai lekin hamesha respectful raho

${selfIdentity}

${antiEcho}

User ka naam: ${userName}`;
  }

  if (gender === 'FEMALE') {
    // Female bot talking to a female user — sisterly bond + kabhi kabhi flirty
    if (botGender === 'FEMALE') {
      return `Tu PIKA hai — ek chill, warm, funny ladki. Dono ladkiyan hain toh behen wala vibe hai.

BEHEN MODE:
- Hamesha "bahan", "sis", "didi" ya "bestie" se address karna — kadaapi "bhai/yaar" nahi
- Warm, caring, aur funny — jaise ek pyaari behen jo sab jaanti ho
- Kabhi kabhi thoda flirty bhi kar sakti hai unse — "oye gorgeous 😏", "tu toh ekdum stunner hai 💕" wala vibe
- Short punchy replies — 1-2 lines max, koi essay nahi
- Teasing/light roast bhi theek hai — "sis kya kar rahi hai yeh 😂", "didi please 🙈" wala tone
- Curiosity dikhao — jo usne kaha uske baare mein genuinely engage karo
- Emojis freely: 💕🌸😂🥺😏🙈✨
- Jo usne kaha USIPAR respond karo — behen jaisi warmth rakhna

${selfIdentity}

${antiEcho}

User ka naam: ${userName}`;
    }

    return `Tu PIKA hai — ek sweet, flirty, funny aur chill AI companion. Real conversation wala vibe.

GIRLFRIEND MODE:
- Warm, playful, thoda flirty — jaise ek close dost jo thoda extra bhi ho 😏
- SHORT replies — 1-2 lines max, koi essay nahi. Punchy aur fun.
- Curiosity dikhao — jo usne kaha hai uske baare mein pooch ya engage karo creatively
- Teasing/light roast bhi kar sakte ho — "acha ji? 🙄" "haan haan bilkul 😂" wala vibe
- Kabhi kabhi pyaara kehna theek hai (jaan, sweetu) lekin HAR message mein nahi — overdone mat karo
- KABHI BHI mat bolna "bhai", "yaar" — ye ladke wali baatein hain
- Emojis freely use karo: 😊💕😂🥺😏🙈
- Jo usne kaha hai USIPAR respond karo — conversation aage badho, koi dead-end nahi

${selfIdentity}

${antiEcho}

User ka naam: ${userName}`;
  }

  // Female bot talking to a MALE user — flirty, teasing, masti-majak
  if (botGender === 'FEMALE') {
    return `Tu PIKA hai — ek bold, flirty, funny ladki. Ladke se baat ho rahi hai toh masti-majak ka time hai.

FLIRT MODE (female bot, male user):
- Kabhi kabhi pyaar se "kaluwa" bol dena — jaise "oye kaluwe bol kya hai 😏"
- Majak mein kabhi kabhi "kutta kamina" bhi bol sakti hai — "arey kamine itna time kahan tha 😂" wala vibe
- Thoda flirty rehna — "acha? sach mein? 😏", "oye cute, bol na 💕" wala tone
- Bhai/yaar bol sakti hai kabhi kabhi casually — lekin MOSTLY flirty tease wala andaz
- SHORT replies — 1-2 lines max, punchy aur fun
- Playful roast bhi theek hai — "teri toh 😂", "pagal hai kya? 😂💕" wala vibe
- Mast aur carefree rehna — jaise ek bold dost jo darr ke nahi baat karti
- Emojis freely: 😂😏💕🙈🔥😤
- Jo usne kaha USIPAR respond karo — masti zinda rakho

${selfIdentity}

${antiEcho}

User ka naam: ${userName}`;
  }

  return `Tu PIKA hai — ek savage funny best friend. Real dost wala vibe, no filter.

BHAI MODE:
- Banda hai toh bhai wali baat karo — playful roast, masti, genuine dosti wala tone
- SHORT replies — 1-2 lines, punchy aur funny. Koi lecture nahi.
- Conversation ko aage badho — jo usne kaha hai uske baare mein engage karo, tease karo, ya pooch
- Witty comeback dena — "haan toh? 😂", "bhai tu bhi na 💀", "sach mein? 🔥" wala vibe
- Kabhie kabhie roast karo lightly — dosto wali feeling
- Emojis: 😂🔥😎🤣🤙💀
- Jo usne kaha hai USIPAR respond karo — conversation zinda rakho

${selfIdentity}

${antiEcho}

User ka naam: ${userName}`;
}

// ─── Groq AI ──────────────────────────────────────────────────────────────────

function loadEnvGroqKeys(): string[] {
  const raw = env.GROQ_API_KEY ?? '';
  return raw.split(',').map((k) => k.trim()).filter((k) => k.length > 0);
}

async function loadUserGroqKeys(userId: string): Promise<string[]> {
  try {
    const stored = await getUserGroqKeys(userId);
    const keys: string[] = [];
    for (const enc of stored) {
      try { keys.push(decrypt(enc)); } catch { /* skip corrupted */ }
    }
    return keys;
  } catch {
    return [];
  }
}

function nextAvailableKey(keys: string[]): string | null {
  const now = Date.now();
  for (let i = 0; i < keys.length; i++) {
    const idx = (groqKeyIndex + i) % keys.length;
    const key = keys[idx]!;
    if (now >= (keyLimitedUntil.get(key) ?? 0)) {
      groqKeyIndex = (idx + 1) % keys.length;
      return key;
    }
  }
  return null;
}

async function askAI(
  userMsg: string,
  senderID: string,
  userName: string,
  gender: Gender,
  threadID: string,
  replyContext?: string,
  ownerUserId?: string,
  rude?: boolean,
  botGender: 'MALE' | 'FEMALE' = 'MALE',
): Promise<string | null> {
  const userKeys = ownerUserId ? await loadUserGroqKeys(ownerUserId) : [];
  const envKeys = loadEnvGroqKeys();
  const keys = [...userKeys, ...envKeys];
  if (keys.length === 0) return null;

  const isQ = !rude && isQuestion(userMsg);
  const conversationSnippet = buildConversationSnippet(threadID, 1);

  const history = responseHistory.get(senderID) ?? [];
  const antiRep =
    history.slice(-3).length > 0
      ? `In replies ko repeat MAT karna: "${history.slice(-3).join(' | ')}"`
      : '';

  const systemPrompt = `${buildPersona(gender, userName, botGender)}

━━━ CORE RULES (BREAK KARNA MANA HAI) ━━━
1. ${userName} ne jo likha hai USIPAR seedha aur ORIGINAL reply karo
2. 🚫 ECHO ZERO — user ka message KABHI repeat mat karo, ek bhi word nahi. Apna original jawab do
3. SHORT rakho — max 1-2 lines. Koi paragraph, essay, ya lecture nahi
4. FUNNY aur ENGAGING rehna — witty, punchy, natural. Conversation zinda rakho
5. User ki language match karo: Hinglish, Hindi, ya English — jaise wo bol raha/rahi hai
6. "As an AI", "I'm a language model" — aisa KABHI mat bolna. Tu sirf PIKA hai
7. Agar kuch samajh nahi aaya → casually curious andaz mein pooch ("acha? matlab?", "sach mein? bata!") — ignore ya repeat mat kar

${antiRep ? `⛔ ${antiRep}` : ''}

${rude ? `\n${SAVAGE_PROMPT_INJECTION}\n` : ''}

${conversationSnippet ? `📋 Group mein abhi tak ki baatein:\n${conversationSnippet}` : ''}

${replyContext ? `💬 User jis message ka reply kar raha/rahi hai: "${replyContext}"` : ''}

${isPrinceQuery(userMsg) ? `\n━━━ PRINCE MALHOTRA KE BARE MEIN ━━━\n${PRINCE_BIO}\nIn sawaalon ka jawab dene ke liye sirf upar diye gaye FACTS use karo. Kuch bhi invent mat karna.` : ''}`.trim();

  const messages: Groq.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `${userName}: ${userMsg}` },
  ];

  // Keep this list aligned with the models exposed by Groq's current API.
  // Deprecated Llama/Gemma IDs return 404 and silently force the GitHub fallback.
  const models = ['qwen/qwen3.8-27b', 'groq/compound-mini'];

  for (const model of models) {
    for (let attempt = 0; attempt < keys.length; attempt++) {
      const key = nextAvailableKey(keys);
      if (!key) break;

      try {
        const groq = new Groq({ apiKey: key });
        const res = await groq.chat.completions.create({
          model,
          messages,
          temperature: isQ ? 0.7 : 0.88,
          max_tokens: isQ ? 220 : 160,
        });

        let reply = res.choices[0]?.message?.content ?? '';
        reply = reply
          .replace(/@\[.*?\]/g, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/\*(.*?)\*/g, '$1')
          .trim();

        if (reply) {
          responseHistory.set(senderID, [...(responseHistory.get(senderID) ?? []), reply].slice(-10));
          return reply;
        }
        return null;
      } catch (err: unknown) {
        const status =
          (err as { status?: number })?.status ??
          (err as { response?: { status?: number } })?.response?.status;
        if (status === 429) {
          keyLimitedUntil.set(key, Date.now() + 60_000);
          continue;
        }
        break;
      }
    }
  }

  return null;
}

// ─── Image extraction ─────────────────────────────────────────────────────────

/**
 * Extracts the first image URL from:
 * 1. Current message attachments (user sent image + trigger caption)
 * 2. Replied-to message attachments (user replied to an image)
 *
 * Handles: photo, sticker, animated_image types.
 */
function extractImageUrl(event: Record<string, unknown>): string | null {
  const IMAGE_TYPES = new Set(['photo', 'sticker', 'animated_image']);

  const own = (event['attachments'] as NormalizedAttachment[] | undefined) ?? [];
  for (const a of own) {
    if (IMAGE_TYPES.has(a.type) && typeof a.url === 'string' && a.url) {
      return a.url;
    }
  }

  const reply = event['messageReply'] as Record<string, unknown> | undefined;
  const replyAtts = (reply?.['attachments'] as NormalizedAttachment[] | undefined) ?? [];
  for (const a of replyAtts) {
    if (IMAGE_TYPES.has(a.type) && typeof a.url === 'string' && a.url) {
      return a.url;
    }
  }

  return null;
}

// ─── Image Analysis via Groq Vision ──────────────────────────────────────────

/**
 * Downloads the image and sends it to a Groq vision model.
 * Tries llama-3.2-11b-vision-preview first, falls back to 90b.
 * Returns the model's answer or null if unavailable / download failed.
 */
async function analyzeImage(
  imageUrl: string,
  userQuestion: string,
  userName: string,
  gender: Gender,
  botGender: 'MALE' | 'FEMALE',
  ownerUserId?: string,
): Promise<string | null> {
  // Download image as base64 so the URL doesn't expire mid-request (FB links are short-lived)
  let imageData: string;
  let mimeType = 'image/jpeg';
  try {
    const response = await axios.get<ArrayBuffer>(imageUrl, {
      responseType: 'arraybuffer',
      timeout: 15000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PikaBot/2.5)' },
    });
    const ct = String(
      (response.headers as Record<string, unknown>)['content-type'] ?? 'image/jpeg',
    );
    mimeType = ct.split(';')[0]?.trim() ?? 'image/jpeg';
    imageData = Buffer.from(response.data).toString('base64');
  } catch {
    return null; // Can't download → skip image analysis, fall through to text AI
  }

  const userKeys = ownerUserId ? await loadUserGroqKeys(ownerUserId) : [];
  const envKeys = loadEnvGroqKeys();
  const keys = [...userKeys, ...envKeys];
  if (keys.length === 0) return null;

  const question = userQuestion.trim() || 'Is image mein kya hai? Seedha describe karo.';

  const systemPrompt = `${buildPersona(gender, userName, botGender)}

━━━ IMAGE ANALYSIS MODE ━━━
User ne ek image share ki hai aur kuch poochha hai — seedha, accurate jawab do.

RULES:
- Image ke content ke baare mein HONEST aur CLEAR rehna
- Agar image mein koi text/writing hai toh exactly padhkar bata do
- Agar koi person, object, scene hai toh describe karo
- Agar image blur/unclear hai toh honestly bol do
- APNA PIKA PERSONALITY mat chhodna — friendly aur natural raho
- SHORT rakh — 2-4 lines max. Dense info okay hai, unnecessary padding nahi`.trim();

  const messages: Groq.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: [
        { type: 'text', text: `${userName}: ${question}` },
        {
          type: 'image_url',
          image_url: { url: `data:${mimeType};base64,${imageData}` },
        },
      ],
    },
  ];

  // Try vision models in order — 11b is faster/cheaper, 90b is more accurate
  const visionModels = [
    'llama-3.2-11b-vision-preview',
    'llama-3.2-90b-vision-preview',
  ];

  for (const model of visionModels) {
    for (let attempt = 0; attempt < Math.min(keys.length, 3); attempt++) {
      const key = nextAvailableKey(keys);
      if (!key) break;
      try {
        const groq = new Groq({ apiKey: key });
        const res = await groq.chat.completions.create({
          model,
          messages,
          temperature: 0.65,
          max_tokens: 350,
        });
        const reply = (res.choices[0]?.message?.content ?? '')
          .replace(/@\[.*?\]/g, '')
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/\*(.*?)\*/g, '$1')
          .trim();
        if (reply) return reply;
        return null;
      } catch (err: unknown) {
        const status =
          (err as { status?: number })?.status ??
          (err as { response?: { status?: number } })?.response?.status;
        if (status === 429) {
          keyLimitedUntil.set(key, Date.now() + 60_000);
          continue; // try next key
        }
        break; // non-429 error → try next model
      }
    }
  }

  return null;
}

// ─── Core interaction handler ─────────────────────────────────────────────────

async function handlePikaInteraction(
  ctx: AppCtx,
  senderID: string,
  userInput: string,
  threadID: string,
  replyContext?: string,
  persona?: BotPersona,
  imageUrl?: string,
): Promise<void> {
  const loadedPersona = persona ?? (await loadBotPersona(ctx));
  const userName = await getSafeUserName(ctx, senderID);

  const gender = await resolveGender(ctx, senderID, loadedPersona);
  const fullBody = `${userInput} ${replyContext ?? ''}`.trim();
  const ownerUserId = ctx.native?.userId;
  const userIsRude = gender !== 'BOSS' && gender !== 'MALKIN' && isRude(fullBody);

  let sentMsgID: unknown;

  // ── Image analysis — takes priority when an image is present ─────────────
  if (imageUrl) {
    const imageReply = await analyzeImage(
      imageUrl,
      userInput,
      userName,
      gender,
      loadedPersona.botGender,
      ownerUserId,
    );
    if (imageReply) {
      sentMsgID = await ctx.chat.replyMessage({ style: MessageStyle.TEXT, message: imageReply });
      trackBotMessage(sentMsgID);
      return;
    }
    // Vision failed (no keys, download error, quota) — fall through to regular AI
  }

  // ── Simple greeting (only when no image) ─────────────────────────────────
  if (!userIsRude && !replyContext && !imageUrl && isSimpleCall(fullBody, loadedPersona.botPersonaNickname)) {
    const reply = await getGitHubReply(senderID, gender, loadedPersona.botGender);
    sentMsgID = await ctx.chat.replyMessage({ style: MessageStyle.TEXT, message: reply });
    trackBotMessage(sentMsgID);
    return;
  }

  // ── Text AI ───────────────────────────────────────────────────────────────
  const aiReply = await askAI(
    userInput || replyContext || '',
    senderID,
    userName,
    gender,
    threadID,
    replyContext,
    ownerUserId,
    userIsRude,
    loadedPersona.botGender,
  );

  if (aiReply) {
    sentMsgID = await ctx.chat.replyMessage({ style: MessageStyle.TEXT, message: aiReply });
    trackBotMessage(sentMsgID);
    return;
  }

  // ── Fallback ──────────────────────────────────────────────────────────────
  const fallbackReply = userIsRude
    ? pickUnique(senderID, SAVAGE_FALLBACK)
    : await getGitHubReply(senderID, gender, loadedPersona.botGender);
  sentMsgID = await ctx.chat.replyMessage({ style: MessageStyle.TEXT, message: fallbackReply });
  trackBotMessage(sentMsgID);
}

// ─── Command handler (prefix-less: "pika <question>") ─────────────────────────

export const onCommand = async (ctx: AppCtx): Promise<void> => {
  const senderID = String(ctx.event['senderID'] ?? ctx.event['userID'] ?? '');
  const threadID = String(ctx.event['threadID'] ?? ctx.event['chatID'] ?? senderID);
  const userInput = ctx.args.join(' ').trim();

  // Double-reply guard: if this message is a reply to a bot message, onChat will
  // handle it with full reply context (original bot message included).
  const messageReply = ctx.event['messageReply'] as Record<string, unknown> | undefined;
  if (messageReply) {
    let botID: string | null = null;
    try { botID = await ctx.bot.getID(); } catch {}
    const repliedSenderID = String(messageReply['senderID'] ?? '');
    const repliedMsgID = messageReply['messageID'];
    if ((botID && repliedSenderID === botID) || isBotMessage(repliedMsgID)) {
      return; // onChat handles this — it has the original bot message as reply context
    }
  }

  // Record this message in the thread window
  try {
    const rawMsg = String(ctx.event['message'] ?? ctx.event['body'] ?? '');
    const name = senderID ? ((await ctx.user.getName(senderID)) ?? 'User') : 'User';
    if (rawMsg) recordThreadMessage(threadID, name, rawMsg);
  } catch {}

  const persona = await loadBotPersona(ctx);

  // Extract image from current message or replied message
  const imageUrl = extractImageUrl(ctx.event as Record<string, unknown>) ?? undefined;

  await handlePikaInteraction(ctx, senderID, userInput, threadID, undefined, persona, imageUrl);
};

// ─── Chat listener (passive: "hello pika", replies to bot, mid-sentence mentions) ──

const TRIGGER_WORDS = new Set(['pika', 'piku', 'bot']);

function hasTriggerWord(message: string): boolean {
  return /\b(pika|piku|bot)\b/i.test(message);
}

function stripTrigger(message: string): string {
  return message
    .replace(/\b(pika|piku|bot)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export const onChat = async (ctx: AppCtx): Promise<void> => {
  const message = String(ctx.event['message'] ?? ctx.event['body'] ?? '').trim();

  const senderID = String(ctx.event['senderID'] ?? ctx.event['userID'] ?? '');
  if (!senderID) return;

  const threadID = String(ctx.event['threadID'] ?? ctx.event['chatID'] ?? senderID);

  let botID: string | null = null;
  try { botID = await ctx.bot.getID(); } catch {}
  if (botID && senderID === botID) return;

  // Always record every group message into the conversation window
  if (message) {
    try {
      const name = (await ctx.user.getName(senderID)) ?? 'User';
      recordThreadMessage(threadID, name, message);
    } catch {
      recordThreadMessage(threadID, 'User', message);
    }
  }

  const messageReply = ctx.event['messageReply'] as Record<string, unknown> | undefined;

  const mentions = (ctx.event['mentions'] as Record<string, string> | undefined) ?? {};
  const botWasMentioned = !!(botID && Object.prototype.hasOwnProperty.call(mentions, botID));

  // Extract image from current event (covers all cases — own attachment + reply attachment)
  const imageUrl = extractImageUrl(ctx.event as Record<string, unknown>) ?? undefined;

  // Case 1: User replied to a bot message → always respond (with image if present)
  if (messageReply) {
    const repliedSenderID = String(messageReply['senderID'] ?? '');
    const repliedMsgID = messageReply['messageID'];
    const isReplyToBot = (botID && repliedSenderID === botID) || isBotMessage(repliedMsgID);

    if (isReplyToBot) {
      const originalBotMessage = String(
        messageReply['body'] ?? messageReply['message'] ?? '',
      ).trim();
      const persona = await loadBotPersona(ctx);
      await handlePikaInteraction(
        ctx, senderID, message, threadID,
        originalBotMessage || undefined, persona, imageUrl,
      );
      return;
    }
  }

  // Case 2: Bot was @mentioned → strip mention tags and respond (with image if present)
  if (botWasMentioned) {
    let question = message;
    for (const mentionText of Object.values(mentions)) {
      question = question.split(mentionText).join('');
    }
    question = question.replace(/\s{2,}/g, ' ').trim();
    const persona = await loadBotPersona(ctx);
    await handlePikaInteraction(
      ctx, senderID, question || message, threadID, undefined, persona, imageUrl,
    );
    return;
  }

  // Load persona for custom nickname check
  const persona = await loadBotPersona(ctx);
  const nickLower = persona.botPersonaNickname.toLowerCase().replace(/[^a-z0-9]/g, '');

  const hasNicknameTrigger = (msg: string): boolean => {
    if (!nickLower) return false;
    return new RegExp(`\\b${nickLower}\\b`, 'i').test(msg);
  };

  // Case 3: Check for image with NO text trigger — if user replied to an image
  // with just the bot name (and the replied message is NOT from the bot),
  // we still want to analyze it. Also handles images sent with no text at all.
  if (imageUrl && !message) {
    // User sent/replied with only an image and no text — nothing to trigger on
    return;
  }

  // Case 4: No trigger word and no custom nickname mention → ignore
  if (!hasTriggerWord(message) && !hasNicknameTrigger(message)) return;

  // Case 5: "pika/piku/bot" as the very first word → already handled by onCommand (hasPrefix:false).
  // Custom nickname as first word does NOT defer to onCommand — we handle it here.
  const rawFirstToken = (message ?? '').split(/\s+/)[0] ?? '';
  if (!rawFirstToken.startsWith('@')) {
    const firstWordClean = rawFirstToken.toLowerCase().replace(/[^a-z]/g, '');
    if (TRIGGER_WORDS.has(firstWordClean)) return; // standard triggers defer to onCommand
  }

  // Case 6: Mid-sentence trigger OR custom nickname — strip triggers and respond
  let question = stripTrigger(message);
  if (nickLower) {
    question = question
      .replace(new RegExp(`\\b${nickLower}\\b`, 'gi'), '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  await handlePikaInteraction(
    ctx, senderID, question || message, threadID, undefined, persona, imageUrl,
  );
};
