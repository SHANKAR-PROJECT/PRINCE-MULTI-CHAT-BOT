/**
 * adminonly.ts
 *
 * Per-thread or session-wide bot-admin-only enforcement.
 *
 * Usage:
 *   adminonly on          — current group/thread only silent (bot admins only can use)
 *   adminonly on all      — ALL groups silent (session-wide)
 *   adminonly off         — re-enable bot for current group/thread
 *   adminonly off all     — re-enable bot for ALL groups (session-wide)
 *
 * DB schema:
 *   Per-thread : db.threads.collection(threadID) → 'adminonly_settings' → { enabled: boolean }
 *   Session-wide: db.bot → 'session_settings' → { adminOnlyEnabled: boolean, ... }
 *
 * Enforcement (completely silent — no notification messages ever sent):
 *   enforceAdminOnly  in on-command.middleware.ts  → blocks prefix & non-prefix commands
 *   enforceAdminOnlyChat in on-chat.middleware.ts  → blocks passive onChat handlers (e.g. pika mid-sentence)
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';

export const config = {
  name: 'adminonly',
  aliases: ['adonly', 'onlyad', 'onlyadmin'] as string[],
  version: '2.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Silence the bot for non-admins — per-group or session-wide. Completely silent (no notification spam).',
  category: 'Bot Admin',
  usage: [
    'on          — current group only: bot silent for non-admins',
    'on all      — ALL groups: bot silent for non-admins',
    'off         — re-enable bot in current group',
    'off all     — re-enable bot in ALL groups',
  ],
  cooldown: 3,
  hasPrefix: true,
  platform: [
    Platforms.Discord,
    Platforms.Telegram,
    Platforms.FacebookMessenger,
  ],
};

// ── DB helpers ────────────────────────────────────────────────────────────────

async function getThreadAdminonlyHandle(db: AppCtx['db'], threadID: string) {
  const coll = db.threads.collection(threadID);
  if (!(await coll.isCollectionExist('adminonly_settings'))) {
    await coll.createCollection('adminonly_settings');
    const h = await coll.getCollection('adminonly_settings');
    await h.set('enabled', false);
    return h;
  }
  return coll.getCollection('adminonly_settings');
}

async function getBotHandle(db: AppCtx['db']) {
  const coll = db.bot;
  if (!(await coll.isCollectionExist('session_settings'))) {
    await coll.createCollection('session_settings');
    const h = await coll.getCollection('session_settings');
    await h.set('adminOnlyEnabled', false);
    await h.set('adminOnlyHideNoti', true);
    await h.set('adminOnlyIgnoreList', []);
    return h;
  }
  return coll.getCollection('session_settings');
}

// ── onCommand ─────────────────────────────────────────────────────────────────

export const onCommand = async (ctx: AppCtx): Promise<void> => {
  const { chat, args, db, event } = ctx;

  const toggle = args[0]?.toLowerCase();
  const scope = args[1]?.toLowerCase();

  if (toggle !== 'on' && toggle !== 'off') {
    return ctx.usage();
  }

  const value = toggle === 'on';
  const isAll = scope === 'all';

  if (isAll) {
    // ── Session-wide (all groups) ───────────────────────────────────────────
    const handle = await getBotHandle(db);
    await handle.set('adminOnlyEnabled', value);
    await handle.set('adminOnlyHideNoti', true); // always silent

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: value
        ? '✅ Admin-only mode **ON** — bot is now silent for non-admins in **ALL groups**.'
        : '✅ Admin-only mode **OFF** — bot is active again in **ALL groups**.',
    });
  } else {
    // ── Per-thread (current group only) ────────────────────────────────────
    const threadID = String(event['threadID'] ?? event['chatID'] ?? '');
    if (!threadID) {
      await chat.replyMessage({ message: '❌ Could not resolve current thread ID.' });
      return;
    }

    const handle = await getThreadAdminonlyHandle(db, threadID);
    await handle.set('enabled', value);

    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: value
        ? '✅ Admin-only mode **ON** — bot is now silent for non-admins in **this group**.'
        : '✅ Admin-only mode **OFF** — bot is active again in **this group**.',
    });
  }
};
