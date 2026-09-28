/**
 * Facebook Messenger Platform Wrapper (fca-unofficial)
 *
 * Pure orchestration layer:
 *   - FacebookApi delegates every method to a single-responsibility lib function.
 *   - No business logic lives here — only wiring between the fca api instance and lib/.
 *   - Types imported from types.ts; normalizeMessageEvent re-exported from utils/.
 *
 * To change any send/receive behaviour, edit the corresponding lib/<method>.ts file.
 */

import { Platforms } from '@/engine/modules/platform/platform.constants.js';

import { UnifiedApi } from '@/engine/adapters/models/api.model.js';
import type {
  SendPayload,
  ReplyMessageOptions,
} from '@/engine/adapters/models/api.model.js';
import type { UnifiedThreadInfo } from '@/engine/adapters/models/thread.model.js';
import type { UnifiedUserInfo } from '@/engine/adapters/models/user.model.js';
import type { Readable } from 'stream';

import axios from 'axios';
import { lruCache } from '@/engine/lib/lru-cache.lib.js';
import { getUserAvatar, updateUserAvatar } from '@/engine/repos/users.repo.js';

import { logger } from '@/engine/modules/logger/logger.lib.js'; // Relocated module
import type { FcaApi } from './types.js';

import { sendMessage } from './lib/sendMessage.js';
import { unsendMessage } from './lib/unsendMessage.js';
import { editMessage } from './lib/editMessage.js';
import { setNickname } from './lib/setNickname.js';
import { getUserInfo } from './lib/getUserInfo.js';
import { setGroupName } from './lib/setGroupName.js';
import { setGroupImage } from './lib/setGroupImage.js';
import { addUserToGroup } from './lib/addUserToGroup.js';
import { removeUserFromGroup } from './lib/removeUserFromGroup.js';
import { setGroupReaction } from './lib/setGroupReaction.js';
import { replyMessage } from './lib/replyMessage.js';
import { reactToMessage } from './lib/reactToMessage.js';
import { getBotID } from './lib/getBotID.js';
import { getFullThreadInfo } from './lib/getFullThreadInfo.js';
import { getFullUserInfo } from './lib/getFullUserInfo.js';
import { getFacebookUID } from './lib/getFacebookUID.js';

// Unsupported operations consolidated into single file for discoverability
import { removeGroupImage } from './unsupported.js';

// FB Messenger has no zero-cost name endpoint — delegate to the database layer which
// stores user/thread names from previous interactions (bot_users / bot_threads tables).
import { getUserName as dbGetUserName } from '@/engine/repos/users.repo.js';
import { getThreadName as dbGetThreadName } from '@/engine/repos/threads.repo.js';

// Re-export normalizeMessageEvent from its dedicated module so existing
// consumers (index.ts dynamic import) continue to resolve it through wrapper.js
export { normalizeMessageEvent } from './utils/normalize-event.js';

// ── FacebookApi ────────────────────────────────────────────────────────────────

class FacebookApi extends UnifiedApi {
  // Private field — fca api instance stays encapsulated; no external code should call fca directly
  readonly #api: FcaApi;
  readonly #sessionId: string;
  readonly #userId: string;

  constructor(fcaApi: FcaApi, sessionId: string, userId: string) {
    super();
    this.platform = Platforms.FacebookMessenger;
    this.#api = fcaApi;
    this.#sessionId = sessionId;
    this.#userId = userId;
  }

  override sendMessage(
    msg: string | SendPayload,
    threadID: string,
  ): Promise<string | undefined> {
    logger.debug('[facebook-messenger] sendMessage called', { threadID });
    return sendMessage(this.#api, msg, threadID);
  }
  override unsendMessage(messageID: string): Promise<void> {
    logger.debug('[facebook-messenger] unsendMessage called', { messageID });
    return unsendMessage(this.#api, messageID);
  }
  override editMessage(
    messageID: string,
    options:
      | string
      | import('@/engine/adapters/models/api.model.js').EditMessageOptions,
  ): Promise<void> {
    logger.debug('[facebook-messenger] editMessage called', { messageID });
    return editMessage(this.#api, messageID, options);
  }
  override setNickname(
    threadID: string,
    userID: string,
    nickname: string,
  ): Promise<void> {
    logger.debug('[facebook-messenger] setNickname called', {
      threadID,
      userID,
    });
    return setNickname(this.#api, threadID, userID, nickname);
  }
  /**
   * Resolves display names with a permanent 3-layer fallback so user UIDs
   * ("User 615912...") NEVER appear — even when the FCA session is degraded.
   *
   * Layer 1 — FCA live call:  works while session cookies are healthy (primary).
   * Layer 2 — LRU cache:      in-memory hit via getUserName(); zero DB round-trip.
   * Layer 3 — DB (bot_users): populated on every incoming message via upsertUser;
   *                           survives session degradation and server restarts.
   *
   * When a real name IS returned by FCA it is written back into the LRU cache
   * via getUserName() so the next degradation-window fallback is instant.
   */
  override async getUserInfo(
    userIds: string[],
  ): Promise<Record<string, { name: string }>> {
    logger.debug('[facebook-messenger] getUserInfo called', {
      userCount: userIds.length,
    });

    const result = await getUserInfo(this.#api, userIds);

    // For each UID, check if FCA returned a fallback "User <uid>" string.
    // If so, resolve the real name from the DB/LRU cache layer.
    await Promise.all(
      userIds.map(async (uid) => {
        const entry = result[uid];
        const isFallback = !entry?.name || /^User \d+$/.test(entry.name);

        if (isFallback) {
          try {
            const cached = await dbGetUserName(uid);
            // Accept any name that isn't itself a UID fallback or generic placeholder
            if (cached && !/^User \d+$/.test(cached) && cached !== 'Unknown user') {
              result[uid] = { ...(entry ?? {}), name: cached };
              logger.debug(
                `[facebook-messenger] getUserInfo: UID fallback for ${uid} → DB name "${cached}"`,
              );
            }
          } catch {
            // Non-fatal — keep the FCA fallback string; better than crashing
          }
        } else if (entry?.name) {
          // FCA returned a real name — write to LRU cache so the next degraded-session
          // lookup for this UID returns instantly from memory without a DB round-trip.
          lruCache.set(`user:name:${uid}`, entry.name);
        }
      }),
    );

    return result;
  }
  override setGroupName(threadID: string, name: string): Promise<void> {
    logger.debug('[facebook-messenger] setGroupName called', {
      threadID,
      name,
    });
    return setGroupName(this.#api, threadID, name);
  }
  override setGroupImage(
    threadID: string,
    imageSource: Buffer | Readable | string,
  ): Promise<void> {
    logger.debug('[facebook-messenger] setGroupImage called', { threadID });
    return setGroupImage(this.#api, threadID, imageSource);
  }
  override removeGroupImage(_threadID: string): Promise<void> {
    logger.debug('[facebook-messenger] removeGroupImage called', {
      threadID: _threadID,
    });
    return removeGroupImage();
  }
  override async getParticipantIDs(threadID: string): Promise<string[]> {
    logger.debug('[facebook-messenger] getParticipantIDs called', { threadID });
    // Always makes a fresh fca call — intentionally bypasses any LRU cache
    const info = await getFullThreadInfo(this.#api, threadID);
    return info.participantIDs ?? [];
  }

  override addUserToGroup(threadID: string, userID: string): Promise<void> {
    logger.debug('[facebook-messenger] addUserToGroup called', {
      threadID,
      userID,
    });
    return addUserToGroup(this.#api, threadID, userID);
  }
  override removeUserFromGroup(
    threadID: string,
    userID: string,
  ): Promise<void> {
    logger.debug('[facebook-messenger] removeUserFromGroup called', {
      threadID,
      userID,
    });
    return removeUserFromGroup(this.#api, threadID, userID);
  }
  override setGroupReaction(threadID: string, emoji: string): Promise<void> {
    logger.debug('[facebook-messenger] setGroupReaction called', {
      threadID,
      emoji,
    });
    return setGroupReaction(this.#api, threadID, emoji);
  }
  override replyMessage(
    threadID: string,
    options: ReplyMessageOptions = {},
  ): Promise<unknown> {
    logger.debug('[facebook-messenger] replyMessage called', { threadID });
    return replyMessage(this.#api, threadID, options);
  }
  override reactToMessage(
    threadID: string,
    messageID: string,
    emoji: string,
  ): Promise<void> {
    logger.debug('[facebook-messenger] reactToMessage called', {
      threadID,
      messageID,
      emoji,
    });
    return reactToMessage(this.#api, threadID, messageID, emoji);
  }
  override getBotID(): Promise<string> {
    logger.debug('[facebook-messenger] getBotID called');
    return getBotID(this.#api);
  }
  override getFullThreadInfo(threadID: string): Promise<UnifiedThreadInfo> {
    logger.debug('[facebook-messenger] getFullThreadInfo called', { threadID });
    return getFullThreadInfo(this.#api, threadID);
  }
  /**
   * Same 3-layer fallback as getUserInfo — DB fallback added so Render's
   * server-IP-blocked Graph API calls don't produce "User <uid>" names.
   *
   * Layer 1 — FCA live call:  works while session cookies are healthy.
   * Layer 2 — LRU cache:      in-process name cache via dbGetUserName().
   * Layer 3 — DB (bot_users): survives session degradation + server restarts.
   */
  override async getFullUserInfo(userID: string): Promise<UnifiedUserInfo> {
    logger.debug('[facebook-messenger] getFullUserInfo called', { userID });
    const info = await getFullUserInfo(this.#api, userID);
    const isFallback = !info.name || /^User \d+$/.test(info.name);
    if (isFallback) {
      try {
        const cached = await dbGetUserName(userID);
        if (cached && !/^User \d+$/.test(cached) && cached !== 'Unknown user') {
          logger.debug(
            `[facebook-messenger] getFullUserInfo: UID fallback for ${userID} → DB name "${cached}"`,
          );
          return { ...info, name: cached };
        }
      } catch { /* non-fatal — keep FCA fallback */ }
    }
    return info;
  }

  override getFacebookUID(
    input: string,
  ): Promise<
    Array<{ userID: string; name: string; profileUrl: string; isVerified: boolean }>
  > {
    logger.debug('[facebook-messenger] getFacebookUID called', { input });
    return getFacebookUID(this.#api, input);
  }

  /**
   * Delegates to the database layer — fca-unofficial has no zero-cost getUserName endpoint.
   * bot_users is populated during upsertUser calls on every incoming message, so names
   * resolved this way reflect the most recently observed display name for the user.
   */
  override getUserName(userID: string): Promise<string> {
    logger.debug('[facebook-messenger] getUserName called (db fallback)', {
      userID,
    });
    return dbGetUserName(userID);
  }

  /**
   * Delegates to the database layer — thread names are stored in bot_threads on first encounter.
   */
  override getThreadName(threadID: string): Promise<string> {
    logger.debug('[facebook-messenger] getThreadName called (db fallback)', {
      threadID,
    });
    return dbGetThreadName(threadID);
  }

  /**
   * Public Graph API photo endpoint — works with any Facebook PSID without additional OAuth scopes.
   * The access_token embedded in the URL is a public app-level token sufficient for profile photos.
   */
  override async getAvatarUrl(userID: string): Promise<string | null> {
    logger.debug('[facebook-messenger] getAvatarUrl called', { userID });

    // WHY: Use fb-avatar:sessionId:userId as the base cache key to allow other bot instances to get a refresh
    const cacheKey = `fb-avatar:${this.#sessionId}:${userID}`;
    const cached = lruCache.get<string>(cacheKey);
    if (cached) return cached;

    const url = `https://graph.facebook.com/${userID}/picture?height=256&width=256&access_token=6628568379%7Cc1e620fa708a1d5696fb991c1bde5662`;

    let redirectUrl: string | undefined;

    try {
      // WHY: resolve the redirect to get the static image URL and avoid IP-based rate limiting on the Graph API
      const response = await axios.get(url, {
        maxRedirects: 0,
        validateStatus: (status) => status >= 200 && status < 400,
      });
      redirectUrl = response.headers.location as string | undefined;
    } catch (error: any) {
      if (error.response?.headers?.location) {
        redirectUrl = error.response.headers.location as string;
      } else {
        logger.warn(
          '[facebook-messenger] Graph API failed for avatar, falling back to DB',
          { error: error },
        );
      }
    }

    if (redirectUrl) {
      lruCache.set(cacheKey, redirectUrl);
      await updateUserAvatar(userID, redirectUrl).catch((err) => {
        logger.warn('[facebook-messenger] Failed to save avatar to db', {
          error: err,
        });
      });
      return redirectUrl;
    }

    // WHY: If the Graph API fails due to rate limits or network issues, use the previously stored DB fallback
    const dbAvatar = await getUserAvatar(userID);
    if (dbAvatar) {
      lruCache.set(cacheKey, dbAvatar);
      return dbAvatar;
    }

    return null;
  }

  /**
   * fca-unofficial exposes no direct member count endpoint — getFullThreadInfo() is the closest
   * available API; it returns participantIDs from the native thread info response.
   * memberCount is preferred (set when fca populates it); participantIDs.length is the fallback.
   * Reads from the SAME thread:fullInfo LRU key that context.model.ts ThreadContext.getInfo() writes,
   * so a prior ctx.thread.getInfo() call in the same join/leave handler serves this at zero cost.
   */
  override async getMemberCount(threadID: string): Promise<number> {
    logger.debug('[facebook-messenger] getMemberCount called', { threadID });
    // Use the identical composite key that context.model.ts ThreadContext.getInfo() writes —
    // if join.ts/leave.ts already resolved thread info, the count comes from cache for free.
    const fullInfoKey = `${this.#userId}:${Platforms.FacebookMessenger}:${this.#sessionId}:thread:fullInfo:${threadID}`;
    const cachedInfo = lruCache.get<UnifiedThreadInfo>(fullInfoKey);
    if (cachedInfo !== undefined) {
      return cachedInfo.memberCount ?? cachedInfo.participantIDs.length;
    }
    // No lruCache.set here — context.model.ts owns writing thread:fullInfo; we are read-only consumers.
    const info = await getFullThreadInfo(this.#api, threadID);
    return info.memberCount ?? info.participantIDs.length;
  }

  /**
   * Ejects the bot from a Facebook Messenger thread using the fca-unofficial removeUserFromGroup API.
   * The bot removes itself (getCurrentUserID) from the target thread — equivalent to leaving the group.
   */
  override async leaveThread(threadID: string): Promise<void> {
    logger.debug('[facebook-messenger] leaveThread called', { threadID });
    const botId = String(this.#api.getCurrentUserID());
    return removeUserFromGroup(this.#api, threadID, botId);
  }
}

// ── Factory ────────────────────────────────────────────────────────────────────

export function createFacebookApi(
  fcaApi: FcaApi,
  sessionId: string,
  userId: string,
): UnifiedApi {
  return new FacebookApi(fcaApi, sessionId, userId);
}
