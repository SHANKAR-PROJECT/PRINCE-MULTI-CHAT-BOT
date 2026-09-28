/**
 * Returns a UnifiedThreadInfo by calling fca-unofficial api.getThreadInfo().
 * Includes participants, admins, nicknames, and the thread emoji from the native response.
 * adminIDs is normalised to a string array since fca returns either string or { id: string }.
 */

import { Platforms } from '@/engine/modules/platform/platform.constants.js';

// @/ alias for cross-cutting model types — avoids fragile ../../../../ relative chains
import { createUnifiedThreadInfo } from '@/engine/adapters/models/thread.model.js';
import type { UnifiedThreadInfo } from '@/engine/adapters/models/thread.model.js';

/** Minimal fca thread info shape returned by api.getThreadInfo(). */
interface FcaThreadInfo {
  adminIDs?: Array<string | { id: string }>;
  threadName?: string | null;
  isGroup?: boolean;
  participantIDs?: string[];
  imageSrc?: string | null;
  /** Group reaction emoji (e.g. "😍"). Present when the group has one set. */
  emoji?: string | null;
  /** 1 = member approval required, 0 = anyone can join. */
  approvalMode?: number | null;
}

interface FcaApi {
  getThreadInfo(
    threadID: string,
    cb: (err: unknown, info: FcaThreadInfo) => void,
  ): void;
}

export function getFullThreadInfo(
  api: FcaApi,
  threadID: string,
): Promise<UnifiedThreadInfo> {
  return new Promise((resolve) => {
    api.getThreadInfo(threadID, (err, info) => {
      if (err) {
        // getThreadInfoGraphQL fails for E2EE DM threads: the threadID is the peer's
        // Facebook user ID, which has no `message_thread` entry in Meta's GraphQL API.
        // Return a minimal stub so commands calling ctx.thread.getInfo() never crash
        // the message pipeline — better to have partial info than a broken handler.
        resolve(
          createUnifiedThreadInfo({
            platform: Platforms.FacebookMessenger,
            threadID,
            name: null,
            isGroup: false,
            memberCount: null,
            participantIDs: [],
            adminIDs: [],
            avatarUrl: null,
          }),
        );
        return;
      }
      const adminIDs = (info.adminIDs ?? []).map((a) =>
        typeof a === 'string' ? a : a.id,
      );
      resolve(
        createUnifiedThreadInfo({
          platform: Platforms.FacebookMessenger,
          threadID,
          name: info.threadName ?? null,
          isGroup: info.isGroup ?? false,
          memberCount: (info.participantIDs ?? []).length || null,
          participantIDs: info.participantIDs ?? [],
          adminIDs,
          avatarUrl: info.imageSrc ?? null,
          emoji: info.emoji ?? null,
          // fca returns approvalMode as 0 (off) or 1 (on); normalise to boolean
          approvalMode: info.approvalMode != null ? info.approvalMode !== 0 : null,
        }),
      );
    });
  });
}
