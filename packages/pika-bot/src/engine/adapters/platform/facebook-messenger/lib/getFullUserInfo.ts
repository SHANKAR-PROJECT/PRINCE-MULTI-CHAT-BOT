/**
 * Returns a UnifiedUserInfo by calling fca-unofficial api.getUserInfo().
 * fca returns gender as a number (legacy: 1=FEMALE, 2=MALE) or string on newer endpoints.
 * Gender is now surfaced on the unified model so commands like pika.ts can use it directly.
 */

import { Platforms } from '@/engine/modules/platform/platform.constants.js';

import { createUnifiedUserInfo } from '@/engine/adapters/models/user.model.js';
import type { UnifiedUserInfo } from '@/engine/adapters/models/user.model.js';

/** Minimal fca user shape returned by api.getUserInfo(). */
interface FcaUserData {
  name?: string;
  firstName?: string;
  vanity?: string | null;
  thumbSrc?: string | null;
  profileUrl?: string | null;
  /** Legacy numeric: 1 = FEMALE, 2 = MALE. Newer endpoints may return a string. */
  gender?: number | string | null;
}

interface FcaApi {
  getUserInfo(
    ids: string[],
    cb: (err: unknown, users: Record<string, FcaUserData> | undefined) => void,
  ): void;
}

/**
 * Normalise fca gender value to 'MALE' | 'FEMALE' | null.
 * Legacy numeric: 1 = FEMALE, 2 = MALE.
 * Newer string values: 'FEMALE', 'MALE' (case-insensitive).
 */
function normaliseFcaGender(raw: number | string | null | undefined): 'MALE' | 'FEMALE' | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') {
    if (raw === 1) return 'FEMALE';
    if (raw === 2) return 'MALE';
    return null;
  }
  const s = String(raw).toLowerCase().trim();
  if (s === 'female' || s === 'f') return 'FEMALE';
  if (s === 'male' || s === 'm') return 'MALE';
  return null;
}

export function getFullUserInfo(
  api: FcaApi,
  userID: string,
): Promise<UnifiedUserInfo> {
  return new Promise((resolve, reject) => {
    api.getUserInfo([userID], (err, users) => {
      if (err) return reject(err);
      const u = users?.[userID] ?? {};
      resolve(
        createUnifiedUserInfo({
          platform: Platforms.FacebookMessenger,
          id: userID,
          name: u.name ?? u.firstName ?? `User ${userID}`,
          firstName: u.firstName ?? null,
          username: u.vanity ?? null,
          avatarUrl: u.thumbSrc ?? u.profileUrl ?? null,
          gender: normaliseFcaGender(u.gender),
        }),
      );
    });
  });
}
