/**
 * onChat Middleware — Cross-Cutting Message Concerns + Thread/User Sync
 *
 * Runs ONCE per incoming message BEFORE the onChat fan-out to individual command modules.
 * Provides the injection point for global message-level concerns that apply to every
 * message regardless of whether it triggers a command.
 *
 * ── Database Sync ─────────────────────────────────────────────────────────────
 * On each message, this middleware checks bot_threads and bot_users for the
 * current (platform, threadID) and (platform, senderID) pairs. If either is
 * absent, it fetches from the platform API and upserts:
 *
 *   1. Thread sync  → ctx.thread.getInfo(threadID) → upsert bot_threads
 *                     + loops participantIDs → upsert each into bot_users
 *   2. Sender check → if senderID still absent after thread sync (e.g. FB Page 1:1,
 *                     Telegram private DM where participantIDs is empty),
 *                     fetches directly via ctx.user.getInfo(senderID)
 *
 * Sync errors are caught and logged — they must never block the command pipeline.
 *
 * Extension points: rate limiting, audit logging, bot-mention filtering, spam detection.
 * Add middleware via use.onChat([yourMiddleware]) in src/middleware/index.ts.
 */

import type {
  MiddlewareFn,
  OnChatCtx,
} from '@/engine/types/middleware.types.js';
import { syncThreadAndParticipants } from '@/engine/services/threads.service.js';
import { syncUser } from '@/engine/services/users.service.js';
import {
  getThreadSessionUpdatedAt,
  upsertThreadSession,
  getThreadName,
} from '@/engine/repos/threads.repo.js';
import {
  getUserSessionUpdatedAt,
  upsertUserSession,
  getUserName,
} from '../repos/users.repo.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';
import { isSystemAdmin } from '@/engine/repos/system-admin.repo.js';

// ── Resync policy ────────────────────────────────────────────────────────────
// Single named constant so the entire hourly-resync behaviour is controlled here.
// Changing this value is the only edit needed to adjust the refetch frequency.
const SYNC_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Syncs the current thread and message sender into the database on first encounter,
 * and re-syncs when their session rows are older than SYNC_INTERVAL_MS (1 hour),
 * then calls next() to continue the middleware chain.
 *
 * The DB check (findUnique selecting only id) is a cheap index-only read. On
 * subsequent messages within the 1-hour window only a lightweight timestamp
 * read occurs — the overhead is negligible in steady state.
 */
export const chatPassthrough: MiddlewareFn<OnChatCtx> = async function (
  ctx,
  next,
): Promise<void> {
  const platform = ctx.native.platform;
  const { logger } = ctx;
  // Resolve session identity from native context — set by the platform transport layer from
  // session/{userId}/{platform}/{sessionId}/ directory at boot time.
  const sessionUserId = ctx.native.userId ?? '';
  const sessionId = ctx.native.sessionId ?? '';
  // senderID is the standard field on message events; fall back to userID for
  // edge cases (some reaction-shaped events that still reach this middleware)
  const senderID = (ctx.event['senderID'] ??
    ctx.event['userID'] ??
    '') as string;
  const threadID = (ctx.event['threadID'] ?? '') as string;

  // All four fields required — partial context can't produce a valid composite session key.
  // Platform listeners that do not yet set userId/sessionId in native context skip sync entirely.
  if (platform && threadID && sessionUserId && sessionId) {
    try {
      // Snapshot before the parallel await so both stale checks use a consistent reference
      // rather than two Date.now() calls separated by a DB round-trip.
      const now = Date.now();
      // Thread and sender staleness reads are independent DB queries — running them in parallel
      // eliminates one full DB round-trip from every message's hot path (they were sequential).
      // senderID guard: when senderID is absent (e.g. some system events) we resolve null as the
      // placeholder so Promise.all sees a uniform element type; the if (senderID) block below
      // ensures we never act on the placeholder value.
      const [threadUpdatedAt, senderUpdatedAt] = await Promise.all([
        getThreadSessionUpdatedAt(sessionUserId, platform, sessionId, threadID),
        senderID
          ? getUserSessionUpdatedAt(
              sessionUserId,
              platform,
              sessionId,
              senderID,
            )
          : Promise.resolve(null as Date | null),
      ]);
      // Null means the thread has never been synced; a timestamp older than SYNC_INTERVAL_MS means the
      // cached metadata (name, member count, admin list) may have drifted from the platform's state.
      const threadStale =
        threadUpdatedAt === null ||
        now - threadUpdatedAt.getTime() > SYNC_INTERVAL_MS;
      if (threadStale) {
        // Log new vs update before the optimistic stamp so the event is always
        // recorded even if the subsequent upsertThreadSession call is skipped.
        if (threadUpdatedAt === null) {
          logger.info(`[database] New thread: ${threadID}`);
        } else {
          logger.info(`[database] Update thread: ${threadID}`);
        }
        // Optimistic timestamp: stamp lastUpdatedAt immediately when the session row already
        // exists so concurrent messages racing the background API fetch don't each detect
        // staleness and each fire redundant syncs.
        // WHY: Safe because the adapter enforces a FK from bot_thread_session → bot_thread.
        // For Discord, upsertThreadSession intelligently intercepts and routes to bot_discord_server_session
        // if the channel belongs to a guild, or bot_threads_session if it's a DM.
        if (threadUpdatedAt !== null) {
          void upsertThreadSession(
            sessionUserId,
            platform,
            sessionId,
            threadID,
          );
        }
        // Fire-and-forget — bot pipeline advances immediately; the platform API fetch and
        // subsequent DB writes run in the background. syncThreadAndParticipants will call
        // upsertThreadSession again on completion, refreshing the timestamp a second time.
        // threadName: raw FCA events include the group name from the MQTT stream's
        // group_thread_info.name. Passing it lets syncThreadAndParticipants store the real
        // name even when Facebook blocks the getThreadInfo Graph API call on server IPs.
        const threadName = (ctx.event['threadName'] as string | undefined) ?? undefined;
        void syncThreadAndParticipants(ctx, threadID, sessionUserId, sessionId, threadName);
      }

      // Always check the sender explicitly — they may not appear in participantIDs on
      // FB Page 1:1 (participant list only contains the page bot) or Telegram private DMs.
      // Also re-sync if the sender's session row is stale even when the thread row is fresh.
      // senderUpdatedAt was fetched in parallel with threadUpdatedAt above.
      if (senderID) {
        const senderStale =
          senderUpdatedAt === null ||
          now - senderUpdatedAt.getTime() > SYNC_INTERVAL_MS;
        if (senderStale) {
          // Log new vs update before the optimistic stamp — same rationale as the thread block above.
          if (senderUpdatedAt === null) {
            logger.info(`[database] New user: ${senderID}`);
          } else {
            logger.info(`[database] Update user: ${senderID}`);
          }
          // Same optimistic stamp pattern as thread: only when the row exists to avoid a
          // FK violation on the very first time this user is seen in this session.
          if (senderUpdatedAt !== null) {
            void upsertUserSession(
              sessionUserId,
              platform,
              sessionId,
              senderID,
            );
          }
          // Fire-and-forget — syncUser calls upsertUserSession again on completion.
          // senderName: raw FCA/E2EE events may include the display name directly from
          // the MQTT stream. Passing it lets syncUser store the real name even when
          // Facebook blocks the getUserInfo Graph API HTTP call (e.g. on Render/AWS IPs).
          const senderName = (ctx.event['senderName'] as string | undefined) ?? undefined;
          void syncUser(ctx, senderID, sessionUserId, sessionId, senderName);
        }
      }
    } catch (err: unknown) {
      // Sync failure must never interrupt the message pipeline; log and continue
      logger.warn('⚠️ [on-chat] DB sync failed — continuing pipeline', {
        error: err,
      });
    }
  }

  await next();
};

/**
 * enforceAdminOnlyChat — blocks passive onChat handlers (e.g. pika mid-sentence triggers)
 * when adminonly is active, making the bot completely silent.
 *
 * Checks (in order, short-circuits on first match):
 *   1. System admin → always passes through
 *   2. Bot admin    → always passes through
 *   3. Session-wide adminonly (adminonly on all) → drop silently
 *   4. Per-thread adminonly  (adminonly on)      → drop silently
 *
 * Completely silent — no reply message ever sent here.
 * Runs AFTER chatPassthrough so thread/user sync still completes for audit purposes.
 */
export const enforceAdminOnlyChat: MiddlewareFn<OnChatCtx> = async function (
  ctx,
  next,
): Promise<void> {
  const sessionUserId = ctx.native.userId ?? '';
  const sessionId = ctx.native.sessionId ?? '';
  const platform = ctx.native.platform;
  const senderID = (ctx.event['senderID'] ?? ctx.event['userID'] ?? '') as string;
  const threadID = (ctx.event['threadID'] ?? '') as string;

  // Without session identity we cannot check → pass through (fail-open)
  if (!sessionUserId || !sessionId || !senderID) {
    await next();
    return;
  }

  // System admins always bypass
  try {
    if (await isSystemAdmin(senderID)) {
      await next();
      return;
    }
  } catch { /* fail-open */ }

  // Bot admins always bypass
  let isAdmin = false;
  try {
    isAdmin = await isBotAdmin(sessionUserId, platform, sessionId, senderID);
  } catch { /* fail-open */ }

  if (isAdmin) {
    await next();
    return;
  }

  // ── Session-wide adminonly (adminonly on all) ──
  try {
    const botColl = ctx.db.bot;
    if (await botColl.isCollectionExist('session_settings')) {
      const h = await botColl.getCollection('session_settings');
      const enabled = (await h.get('adminOnlyEnabled')) as boolean | null;
      if (enabled === true) return; // drop silently
    }
  } catch { /* fail-open */ }

  // ── Per-thread adminonly (adminonly on) ──
  if (threadID) {
    try {
      const threadColl = ctx.db.threads.collection(threadID);
      if (await threadColl.isCollectionExist('adminonly_settings')) {
        const h = await threadColl.getCollection('adminonly_settings');
        const enabled = (await h.get('enabled')) as boolean | null;
        if (enabled === true) return; // drop silently
      }
    } catch { /* fail-open */ }
  }

  await next();
};

// ── Colorful Message Log Box ─────────────────────────────────────────────────
// ANSI 256-colour escape codes (matching banner.ts palette for consistency)
const _R    = '\x1b[0m';
const _B    = '\x1b[1m';
const _PINK = '\x1b[38;5;213m';
const _CYAN = '\x1b[38;5;51m';
const _GOLD = '\x1b[38;5;220m';
const _WHT  = '\x1b[38;5;255m';
const _PRP  = '\x1b[38;5;135m';
const _LBLU = '\x1b[38;5;117m';
const _ORG  = '\x1b[38;5;214m';
const _GRN  = '\x1b[38;5;118m';
const _TEAL = '\x1b[38;5;86m';
const _MAG  = '\x1b[38;5;201m';

// Inner content width (chars between ║ borders — matches banner.ts W=38 for same box width)
const _MW = 42;

function _msgRow(content: string): string {
  // Strip ANSI before measuring so colour codes don't inflate the visible length
  const visible = content.replace(/\x1b\[[0-9;]*m/g, '').length;
  const pad = Math.max(0, _MW - visible);
  return `${_PRP}║${_R}${content}${' '.repeat(pad)}${_PRP}║${_R}`;
}

interface _MsgBoxOpts {
  platform: string;
  groupName: string;
  groupId: string;
  userName: string;
  userId: string;
  message: string;
}

function _buildMsgBox(o: _MsgBoxOpts): string {
  const trunc = (s: string, max: number): string =>
    s.length > max ? s.slice(0, max - 1) + '…' : s;

  // Each row prefix:  "  " (2) + emoji (2) + " label  : " (12) = 16 visible chars
  // → value gets _MW - 16 = 26 chars max
  const MAX_V = _MW - 16;

  // ── Borders — use ─ (U+2500 light horizontal, 1-col wide everywhere) ────────
  // NOTE: ═ (U+2550 double horizontal) renders as 2 cols in many mobile/CJK fonts
  // causing the border lines to wrap. ─ is universally 1 column wide.
  const top    = `${_GOLD}╔${'─'.repeat(_MW)}╗${_R}`;
  const sep    = `${_GOLD}╠${'─'.repeat(_MW)}╣${_R}`;
  const footer = `${_GOLD}╚${'─'.repeat(_MW)}╝${_R}`;

  // ── Title row (centered inside the box as a content row) ──────────────────
  // "🔥 PRINCE MALHOTRA 🔥" — emoji rendered as content, not in border line
  const TITLE      = '🔥 PRINCE MALHOTRA 🔥';
  // Treat each emoji as 2 cols wide; TITLE visible cols = 2+1+15+1+2 = 21
  const TITLE_VCOLS = 21;
  const tlPad = Math.floor((_MW - TITLE_VCOLS) / 2);
  const trPad = _MW - TITLE_VCOLS - tlPad;
  const titleRow =
    `${_GOLD}║${_R}${' '.repeat(tlPad)}${_B}${_PINK}${TITLE}${_R}${' '.repeat(trPad)}${_GOLD}║${_R}`;

  // ── Time ───────────────────────────────────────────────────────────────────
  const now = new Date();
  const pd = (n: number) => String(n).padStart(2, '0');
  const time = `${pd(now.getHours())}:${pd(now.getMinutes())}:${pd(now.getSeconds())}`;

  // ── Platform display name ─────────────────────────────────────────────────
  const platDisplay: Record<string, string> = {
    'facebook-messenger': 'Facebook Messenger',
    'facebook-page':      'Facebook Page',
    'telegram':           'Telegram',
    'discord':            'Discord',
  };
  const platName = platDisplay[o.platform] ?? o.platform;

  // ── Rows ──────────────────────────────────────────────────────────────────
  const rows = [
    _msgRow(`  ${_CYAN}📱 Platform : ${_R}${_WHT}${trunc(platName,        MAX_V)}${_R}`),
    _msgRow(`  ${_GRN }👥 Group    : ${_R}${_WHT}${trunc(o.groupName,     MAX_V)}${_R}`),
    _msgRow(`  ${_GOLD}🆔 Group ID : ${_R}${_LBLU}${trunc(o.groupId,      MAX_V)}${_R}`),
    _msgRow(`  ${_PINK}👤 Sender   : ${_R}${_WHT}${trunc(o.userName,      MAX_V)}${_R}`),
    _msgRow(`  ${_ORG }🔑 User ID  : ${_R}${_LBLU}${trunc(o.userId,       MAX_V)}${_R}`),
    _msgRow(`  ${_TEAL}💬 Message  : ${_R}${_B}${_WHT}${trunc(o.message,  MAX_V)}${_R}`),
    _msgRow(`  ${_MAG }🕐 Time     : ${_R}${_WHT}${time}${_R}`),
  ];

  return ['', top, titleRow, sep, ...rows, footer, ''].join('\n');
}

export const chatLogThread: MiddlewareFn<OnChatCtx> = async function (
  ctx,
  next,
): Promise<void> {
  const { threadID, senderID, message } = ctx.event;
  const { logger } = ctx;
  const { platform } = ctx.native;

  // Guard: only log text messages (skip photo/sticker/etc. without caption)
  if (message) {
    const rawThreadId = String(threadID ?? '');
    const rawUserId   = String(senderID  ?? '');

    // Resolve display names from DB — graceful fallback to raw IDs on any error
    let groupName = rawThreadId;
    let userName  = rawUserId;

    if (rawThreadId) {
      try {
        const n = await getThreadName(rawThreadId);
        // Only use the DB value when it's a real name (not the 'Unknown thread' sentinel
        // that fires before the background sync has populated the DB).
        if (n && n !== rawThreadId && n !== 'Unknown thread') groupName = n;
      } catch { /* non-fatal */ }
    }

    // If DB had no name yet, fall back to the thread name from the MQTT event itself
    // (fca puts group_thread_info.name on every group message — zero extra HTTP call).
    if (groupName === rawThreadId) {
      const eventThreadName = (ctx.event['threadName'] as string | undefined) ?? '';
      if (eventThreadName) groupName = eventThreadName;
    }

    // Final fallback: full thread info via LRU cache (ctx.thread.getInfo uses a separate
    // 3-hour per-session LRU cache keyed by threadID). After syncThreadAndParticipants
    // completes once successfully, this cache holds the real group name with zero HTTP cost
    // on every subsequent message. For E2EE bridge events that carry no threadName field
    // and whose group records may have a null name in the threads DB (due to API errors),
    // this is the last reliable resolution path before falling back to the raw thread ID.
    if (groupName === rawThreadId && rawThreadId) {
      try {
        const info = await ctx.thread.getInfo(rawThreadId);
        const n = info.name?.trim() ?? '';
        if (n && n !== rawThreadId && n !== 'Unknown thread') groupName = n;
      } catch { /* non-fatal */ }
    }

    if (rawUserId) {
      try {
        const n = await getUserName(rawUserId);
        // Filter both the raw UID fallback ("User 615912…") and the DB sentinel
        // "Unknown user" — either means no real name is available yet.
        if (n && n !== rawUserId && n !== 'Unknown user' && !/^User \d+$/.test(n)) userName = n;
      } catch { /* non-fatal */ }
    }

    // Emit the colourful ANSI box directly to the dashboard relay (no timestamp prefix)
    logger.emitRaw(_buildMsgBox({
      platform,
      groupName,
      groupId: rawThreadId,
      userName,
      userId:  rawUserId,
      message: String(message),
    }));
  }
  await next();
};
