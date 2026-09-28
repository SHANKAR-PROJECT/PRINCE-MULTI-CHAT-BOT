/**
 * Resend State Library
 *
 * Tracks:
 *   1. resendEnabledThreads — which (sessionId, threadID) pairs have resend ON
 *   2. messageCache — last 300 messages per session, keyed by messageID
 *      (needed because message_unsend only gives messageID, not the body)
 */

const MAX_CACHE_SIZE = 300;

export interface CachedAttachment {
  url: string;
  type?: string;
}

export interface CachedMessage {
  body: string;
  senderID: string;
  senderName: string;
  threadID: string;
  attachments: CachedAttachment[];
}

/** sessionId → Set of threadIDs where resend is enabled */
const resendEnabledThreads = new Map<string, Set<string>>();

/** sessionId → Map<messageID, CachedMessage> */
const messageCache = new Map<string, Map<string, CachedMessage>>();

// ── Resend toggle ─────────────────────────────────────────────────────────────

export function enableResend(sessionId: string, threadID: string): void {
  if (!resendEnabledThreads.has(sessionId)) {
    resendEnabledThreads.set(sessionId, new Set());
  }
  resendEnabledThreads.get(sessionId)!.add(threadID);
}

export function disableResend(sessionId: string, threadID: string): void {
  resendEnabledThreads.get(sessionId)?.delete(threadID);
}

export function isResendEnabled(sessionId: string, threadID: string): boolean {
  return resendEnabledThreads.get(sessionId)?.has(threadID) ?? false;
}

// ── Message cache ─────────────────────────────────────────────────────────────

export function cacheMessage(
  sessionId: string,
  messageID: string,
  data: CachedMessage,
): void {
  if (!messageCache.has(sessionId)) {
    messageCache.set(sessionId, new Map());
  }
  const cache = messageCache.get(sessionId)!;

  // Evict oldest entry if over limit
  if (cache.size >= MAX_CACHE_SIZE) {
    const firstKey = cache.keys().next().value;
    if (firstKey !== undefined) cache.delete(firstKey);
  }

  cache.set(messageID, data);
}

export function getCachedMessage(
  sessionId: string,
  messageID: string,
): CachedMessage | undefined {
  return messageCache.get(sessionId)?.get(messageID);
}

export function deleteCachedMessage(
  sessionId: string,
  messageID: string,
): void {
  messageCache.get(sessionId)?.delete(messageID);
}
