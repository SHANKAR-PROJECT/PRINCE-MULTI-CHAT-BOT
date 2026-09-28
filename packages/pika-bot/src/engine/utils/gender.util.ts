/**
 * gender.util.ts — Shared gender detection for any command that needs it.
 *
 * Priority chain (same as pika.ts fetchGender, kept in sync intentionally):
 *   1. In-memory cache  — fastest, survives within a single process run
 *   2. DB user profile  — survives restarts, set by pika.ts after platform fetch
 *   3. Platform API     — Facebook Messenger returns 'MALE'/'FEMALE'; others return nothing
 *   4. Default MALE     — safe fallback when platform gives no signal
 *
 * Cache is module-level so results are shared across all callers in the same process.
 * pika.ts has its own identical cache — whichever detects first wins for its own callers.
 */

import type { BaseCtx } from '@/engine/types/controller.types.js';

const genderCache = new Map<string, 'MALE' | 'FEMALE'>();

/**
 * Detects the gender of a platform user ID.
 * Returns 'MALE' or 'FEMALE'. Never throws — always falls back to 'MALE'.
 */
export async function detectGender(
  ctx: BaseCtx,
  uid: string,
): Promise<'MALE' | 'FEMALE'> {
  if (!uid) return 'MALE';

  // 1. Memory cache
  const cached = genderCache.get(uid);
  if (cached) return cached;

  // 2. DB profile (written by pika.ts after a platform fetch)
  try {
    const userColl = ctx.db.users.collection(uid);
    if (await userColl.isCollectionExist('profile')) {
      const profile = await userColl.getCollection('profile');
      const stored = (await profile.get('gender')) as string | undefined;
      if (stored === 'FEMALE') { genderCache.set(uid, 'FEMALE'); return 'FEMALE'; }
      if (stored === 'MALE')   { genderCache.set(uid, 'MALE');   return 'MALE';   }
    }
  } catch {}

  // 3. Platform API — Facebook Messenger exposes gender; Discord/Telegram do not
  try {
    const info = await ctx.user.getInfo(uid);
    const g = (info as unknown as Record<string, unknown>)['gender'] as string | undefined;
    if (g === 'FEMALE' || g === 'MALE') {
      genderCache.set(uid, g);
      // Persist so future calls (and restarts via pika.ts) skip the API call
      try {
        const userColl = ctx.db.users.collection(uid);
        const profile = await userColl.getCollection('profile');
        await profile.set('gender', g);
      } catch {}
      return g;
    }
  } catch {}

  // 4. Default
  return 'MALE';
}
