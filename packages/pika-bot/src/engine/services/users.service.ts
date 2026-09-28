/**
 * Users Service — platform user-info fetching and persistence orchestration.
 *
 * Called from two places:
 *   1. threads.service — when walking a thread's participantIDs after a new thread is synced
 *   2. on-chat.middleware — for the event sender specifically (may not appear in participantIDs
 *      on FB Page 1:1 or Telegram private-chat contexts)
 *
 * Errors are caught and logged at the individual-user level so one failing getInfo()
 * (e.g. network hiccup, rate limit) never skips the remaining participants.
 */

import type { BaseCtx } from '@/engine/types/controller.types.js';
import { toBotUserData } from '@/engine/models/users.model.js';
import { createUnifiedUserInfo } from '@/engine/adapters/models/user.model.js';
import {
  upsertUser,
  upsertUserSession,
  userExists,
} from '@/engine/repos/users.repo.js';
import { logger } from '@/engine/modules/logger/logger.lib.js'; // Relocated module

/**
 * Fetches user info from the platform for a single user ID and upserts the result.
 *
 * Errors are swallowed after logging so the bot pipeline never stalls because one
 * user's profile endpoint is temporarily unavailable.
 */
export async function syncUser(
  ctx: BaseCtx,
  userId: string,
  sessionUserId: string,
  sessionId: string,
  knownName?: string,
): Promise<void> {
  try {
    // Staleness is now determined by on-chat.middleware before calling this function —
    // the middleware compares lastUpdatedAt against SYNC_INTERVAL_MS and only calls here
    // when the session row is absent or older than 1 hour. No guard needed here.
    const info = await ctx.user.getInfo(userId);
    const botUserData = toBotUserData(info);

    // If getInfo returned a UID fallback ("User <numericId>") but the caller already
    // has the real name (e.g. from the raw FCA message event's senderName field),
    // use that real name instead. This fixes Render/AWS deployments where Facebook
    // blocks direct Graph API HTTP calls so getUserInfo always returns "User <uid>".
    const isInfoFallback = !botUserData.name || /^User \d+$/.test(botUserData.name);
    if (isInfoFallback && knownName && !/^User \d+$/.test(knownName)) {
      botUserData.name = knownName;
    }

    // Service-level guard: if name is still a UID fallback after knownName substitution,
    // skip the DB write entirely. upsertUser also guards this, but checking early avoids
    // the unnecessary userExists DB read below.
    const isFallback = !botUserData.name || /^User \d+$/.test(botUserData.name);
    if (!isFallback) {
      // WHY: user.getInfo produces a low-quality avatarUrl for FB Messenger. We only want to set avatarUrl
      // if the user is completely new. If the user already exists, we strip avatarUrl
      // from the payload to prevent overwriting high-res avatars previously fetched by getAvatarUrl.
      const exists = await userExists(ctx.native.platform, userId);
      if (exists) {
        botUserData.avatarUrl = null;
      }
      await upsertUser(botUserData);
    }

    // Always stamp the session — so the 1-hour staleness window applies and
    // subsequent messages from this user don't re-trigger syncUser on every message.
    await upsertUserSession(
      sessionUserId,
      ctx.native.platform,
      sessionId,
      userId,
    );
  } catch (err: unknown) {
    logger.warn(
      // Embed message in the log string — Winston's JSON transport does not serialize
      // Error.message by default, so the root cause disappears from structured log output.
      `⚠️ [users.service] Failed to sync user ${userId}: ${err instanceof Error ? err.message : String(err)}`,
      {
        error:
          err instanceof Error
            ? { name: err.name, message: err.message }
            : String(err),
      },
    );

    // API call failed (e.g. Render IP blocked by Facebook getUserInfo).
    // If the caller already knows the real name (from MQTT senderName field),
    // save a minimal user record so the dashboard shows the real name instantly
    // and DB lookups in subsequent messages resolve without another API call.
    if (knownName && !/^User \d+$/.test(knownName)) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const minimalInfo = createUnifiedUserInfo({
          platform: ctx.native.platform as any,
          id: userId,
          name: knownName,
        });
        await upsertUser(toBotUserData(minimalInfo));
        await upsertUserSession(sessionUserId, ctx.native.platform, sessionId, userId);
        logger.info(`[users.service] Saved user name from event: "${knownName}" (${userId})`);
      } catch {
        // Best-effort — never block the message pipeline
      }
    }
  }
}

/**
 * Syncs a list of user IDs concurrently — used when hydrating a thread's participantIDs.
 *
 * Promise.allSettled ensures a rejection from one user's getInfo() never prevents the
 * remaining users from being stored. Individual errors are handled inside syncUser().
 */
export async function syncUsers(
  ctx: BaseCtx,
  userIds: string[],
  sessionUserId: string,
  sessionId: string,
): Promise<void> {
  await Promise.allSettled(
    userIds.map((id) => syncUser(ctx, id, sessionUserId, sessionId)),
  );
}
