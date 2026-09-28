/**
 * AutoConvo State — shared between autoconvo command and autoconvo event.
 *
 * One war slot per session (not per thread) — same as original design.
 * Key: sessionId
 */

export interface AutoConvoEntry {
  /** UID of the user currently in war mode */
  targetUID: string;
  /** Thread where war was triggered */
  threadID: string;
  /** Running interval that sends periodic gali messages */
  intervalId: ReturnType<typeof setInterval> | null;
  /**
   * Send function captured at activation time — wraps the live api + threadID
   * so interval callbacks don't need to re-acquire context.
   */
  sendFn: (msg: string, targetUID: string, targetName: string) => Promise<void>;
  /**
   * IDs of all messages the bot sent during war mode.
   * Collected so they can all be unsent when the target says sorry.
   */
  sentMessageIDs: string[];
}

import { removeFromWarzone } from './warzone-registry.lib.js';

export const autoConvoState = new Map<string, AutoConvoEntry>();

export function autoConvoKey(sessionId: string): string {
  return sessionId;
}

export function stopAutoConvo(sessionId: string, platform?: string): void {
  const entry = autoConvoState.get(sessionId);
  if (!entry) return;
  if (entry.intervalId !== null) {
    clearInterval(entry.intervalId);
  }
  // Unblock the target — they can use commands again
  removeFromWarzone(sessionId, entry.targetUID, platform);
  autoConvoState.delete(sessionId);
}
