/**
 * War Mode State — shared between war.ts command and war.ts event handler.
 *
 * Keyed by sessionId only — war is GLOBAL for the session.
 * Once a UID is targeted, the bot roasts them in ANY group or inbox,
 * not just the thread where war was enabled.
 *
 * One session can have multiple simultaneous war targets.
 */

import { normalizePlatformUserId } from '@/engine/utils/platform-user-id.util.js';

export interface WarEntry {
  lang: string;
}

// Map<sessionId, Map<targetUID, WarEntry>>
export const warState = new Map<string, Map<string, WarEntry>>();

/** Add (or update) a war target for this session. */
export function addWar(
  sessionId: string,
  targetUID: string,
  lang: string,
  platform?: string,
): void {
  if (!warState.has(sessionId)) warState.set(sessionId, new Map());
  warState
    .get(sessionId)!
    .set(normalizePlatformUserId(platform ?? '', targetUID), { lang });
}

/**
 * Remove a war target.
 * - If targetUID is provided: removes only that UID.
 * - If targetUID is omitted: removes ALL war targets for the session.
 * Returns true if anything was removed.
 */
export function removeWar(
  sessionId: string,
  targetUID?: string,
  platform?: string,
): boolean {
  const targets = warState.get(sessionId);
  if (!targets || targets.size === 0) return false;
  if (!targetUID) {
    warState.delete(sessionId);
    return true;
  }
  return targets.delete(normalizePlatformUserId(platform ?? '', targetUID));
}

/** Returns the war entry for a specific target UID in this session, or undefined. */
export function getWarEntry(
  sessionId: string,
  senderUID: string,
  platform?: string,
): WarEntry | undefined {
  return warState
    .get(sessionId)
    ?.get(normalizePlatformUserId(platform ?? '', senderUID));
}

/** Returns all active war targets for this session (may be empty). */
export function getAllWarTargets(sessionId: string): Map<string, WarEntry> {
  return warState.get(sessionId) ?? new Map();
}
