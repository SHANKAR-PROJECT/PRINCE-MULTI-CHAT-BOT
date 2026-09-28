/**
 * Warzone Registry — shared blocked-user state for war and autoconvo modes.
 *
 * When a user is in the warzone:
 *   - ALL their commands are silently ignored (no response)
 *   - ALL passive onChat handlers are skipped
 *   - onReply flows are skipped
 *   - ONLY the war/autoconvo event handlers still fire (to send gali + detect sorry)
 *
 * Registry key: sessionId → Set of blocked senderIDs
 * Both war and autoconvo write to this same registry so the block is unified.
 */

import { normalizePlatformUserId } from '@/engine/utils/platform-user-id.util.js';

const registry = new Map<string, Set<string>>();

/** Block a user from receiving any command responses for this session. */
export function addToWarzone(
  sessionId: string,
  senderID: string,
  platform?: string,
): void {
  if (!registry.has(sessionId)) {
    registry.set(sessionId, new Set());
  }
  registry.get(sessionId)!.add(normalizePlatformUserId(platform ?? '', senderID));
}

/** Unblock a user — they can use commands again. */
export function removeFromWarzone(
  sessionId: string,
  senderID: string,
  platform?: string,
): void {
  registry
    .get(sessionId)
    ?.delete(normalizePlatformUserId(platform ?? '', senderID));
}

/** Returns true if the user is currently blocked in this session. */
export function isInWarzone(
  sessionId: string,
  senderID: string,
  platform?: string,
): boolean {
  return (
    registry
      .get(sessionId)
      ?.has(normalizePlatformUserId(platform ?? '', senderID)) ?? false
  );
}
