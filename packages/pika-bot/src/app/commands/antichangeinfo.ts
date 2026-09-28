/**
 * antichangeinfo.ts — Pika-Bot
 *
 * Group admin command that locks group info so non-admins cannot change:
 *   - Group name   (subcommand: name)
 *   - Group avatar (subcommand: avt)
 *   - Nicknames    (subcommand: nickname)
 *
 * Usage:
 *   !antichangeinfo name [on|off]
 *   !antichangeinfo avt [on|off]
 *   !antichangeinfo nickname [on|off]
 *
 * DB schema  (db.threads.collection(threadID) → 'antichangeinfo'):
 *   'name'     → { enabled: boolean; value: string | null }
 *   'avatar'   → { enabled: boolean; value: string | null }
 *                value = base64 data URI "data:image/jpeg;base64,..." — stored
 *                immediately at lock time so Facebook CDN URL expiry is irrelevant.
 *   'nickname' → { enabled: boolean; map: Record<string, string | null> }
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import { isBotAdmin } from '@/engine/repos/credentials.repo.js';
import axios from 'axios';

export const config: CommandConfig = {
  name: 'antichangeinfo',
  aliases: ['aci', 'antichange'] as string[],
  version: '1.1.1',
  role: Role.BOT_ADMIN,
  author: 'Pika-Bot',
  description:
    'Prevent non-admins from changing group name, avatar, or member nicknames.',
  category: 'Group Management',
  usage: [
    'name [on|off] [group name]  — Lock/unlock the group name (E2EE groups: provide name manually)',
    'avt [on|off]                — Lock/unlock the group avatar',
    'nickname [on|off]           — Lock/unlock member nicknames',
  ],
  cooldown: 5,
  hasPrefix: true,
  platform: [Platforms.FacebookMessenger],
};

// ── Shared type (also imported by the event handler) ──────────────────────────

export interface AciEntry {
  enabled: boolean;
  value?: string | null;
  map?: Record<string, string | null>;
}

// ── Avatar download helper ─────────────────────────────────────────────────────

/**
 * Downloads an image URL immediately and returns a base64 data URI.
 * Storing base64 means the saved avatar is immune to Facebook CDN URL expiry —
 * the URL is valid when we fetch it now; we never need to re-fetch it.
 */
export async function downloadAvatarToBase64(url: string): Promise<string | null> {
  try {
    const response = await axios.get<ArrayBuffer>(url, {
      responseType: 'arraybuffer',
      timeout: 15_000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      },
    });
    const buffer = Buffer.from(response.data);
    // Detect MIME from Content-Type header; fall back to jpeg (most FB avatars are jpeg)
    const contentType =
      (response.headers['content-type'] as string | undefined)?.split(';')[0]?.trim() ??
      'image/jpeg';
    return `data:${contentType};base64,${buffer.toString('base64')}`;
  } catch {
    return null;
  }
}

// ── DB helper ─────────────────────────────────────────────────────────────────

export async function getAciHandle(db: AppCtx['db'], threadID: string) {
  const coll = db.threads.collection(threadID);
  if (!(await coll.isCollectionExist('antichangeinfo'))) {
    await coll.createCollection('antichangeinfo');
    const h = await coll.getCollection('antichangeinfo');
    await h.set('name', { enabled: false, value: null } satisfies AciEntry);
    await h.set('avatar', { enabled: false, value: null } satisfies AciEntry);
    await h.set('nickname', { enabled: false, map: {} } satisfies AciEntry);
    return h;
  }
  return coll.getCollection('antichangeinfo');
}

// ── onCommand ─────────────────────────────────────────────────────────────────

export const onCommand = async ({
  chat,
  args,
  db,
  event,
  thread,
  usage,
}: AppCtx): Promise<void> => {
  const threadID = event['threadID'] as string;
  const sub = args[0]?.toLowerCase();
  const toggle = args[1]?.toLowerCase();

  const validSubs = ['name', 'avt', 'avatar', 'nickname'];
  if (!validSubs.includes(sub ?? '') || !['on', 'off'].includes(toggle ?? ''))
    return usage();

  const handle = await getAciHandle(db, threadID);
  const enable = toggle === 'on';

  // ── name ──────────────────────────────────────────────────────────────────
  if (sub === 'name') {
    let lockedName: string | null = null;
    if (enable) {
      // args[2+] may carry a manually specified name — useful for E2EE groups where
      // getFullThreadInfo() returns threadName=null (Meta's GraphQL does not expose
      // encrypted group names). Join all remaining args so names with spaces work:
      // e.g. "!aci name on My Group Name" → lockedName = "My Group Name"
      const manualName = args.slice(2).join(' ').trim() || null;

      if (manualName) {
        lockedName = manualName;
      } else {
        // Try getFullThreadInfo first (works for regular groups)
        const info = await thread.getInfo().catch(() => null);
        lockedName = info?.name ?? null;

        // Fallback: DB-backed thread name (populated from previous thread-name events).
        // This is the only reliable source for E2EE groups where the GraphQL API returns null.
        if (!lockedName) {
          const dbName = await thread.getName().catch(() => '');
          lockedName = dbName || null;
        }
      }

      if (!lockedName) {
        await chat.replyMessage({
          style: MessageStyle.MARKDOWN,
          message:
            '⚠️ Could not fetch the group name automatically (this is common in E2EE groups).\n\n' +
            'Please provide the name manually:\n**!aci name on <group name>**\n\nExample: `!aci name on My Group`',
        });
        return;
      }
    }
    await handle.set('name', { enabled: enable, value: lockedName } satisfies AciEntry);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: enable
        ? `🔒 Group name locked. Saved name: **${lockedName}**\nNon-admins can no longer change the group name.`
        : '🔓 Group name lock removed. Anyone can change the group name.',
    });
    return;
  }

  // ── avatar ────────────────────────────────────────────────────────────────
  if (sub === 'avt' || sub === 'avatar') {
    let lockedAvatarData: string | null = null;
    if (enable) {
      const info = await thread.getInfo().catch(() => null);
      const avatarUrl = info?.avatarUrl ?? null;
      if (avatarUrl) {
        // Download immediately — base64 storage avoids Facebook CDN URL expiry
        lockedAvatarData = await downloadAvatarToBase64(avatarUrl);
      }
    }
    await handle.set('avatar', { enabled: enable, value: lockedAvatarData } satisfies AciEntry);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: enable
        ? lockedAvatarData
          ? '🔒 Group avatar locked. Current avatar downloaded and saved as baseline.\nNon-admins can no longer change the group avatar.'
          : '🔒 Group avatar locked. (Could not download current avatar — the first avatar set by a bot admin will become the baseline.)\nNon-admins can no longer change the group avatar.'
        : '🔓 Group avatar lock removed. Anyone can change the group avatar.',
    });
    return;
  }

  // ── nickname ──────────────────────────────────────────────────────────────
  if (sub === 'nickname') {
    await handle.set('nickname', { enabled: enable, map: {} } satisfies AciEntry);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: enable
        ? '🔒 Nicknames locked. Non-admins can no longer change member nicknames.\n(Bot admin-set nicknames are automatically saved as the locked values.)'
        : '🔓 Nickname lock removed. Anyone can change nicknames.',
    });
    return;
  }
};
