/**
 * /war — War Mode
 *
 * Target a specific UID — bot auto-replies to every message they send
 * in ANY thread/inbox (global per session) with a random roast, optionally translated.
 *
 * Usage:
 *   war on <UID> [langCode]  — start war mode (global, fires everywhere)
 *   war off [UID]            — stop war for specific UID, or all if no UID given
 *   war status               — show all active war targets
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import { OptionType } from '@/engine/modules/command/command-option.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import {
  addWar,
  removeWar,
  getAllWarTargets,
} from '@/app/lib/war-state.lib.js';
import { addToWarzone, removeFromWarzone } from '@/app/lib/warzone-registry.lib.js';
import { normalizePlatformUserId } from '@/engine/utils/platform-user-id.util.js';

export const config: CommandConfig = {
  name: 'war',
  aliases: ['wartarget'] as string[],
  version: '2.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description: 'Kisi specific UID ko target karo — uski har message pe roast reply karega (sabhi groups + inbox mein).',
  category: 'Bot Admin',
  usage: 'war on <UID> [langCode] / war off [UID] / war status',
  cooldown: 3,
  hasPrefix: true,
  options: [
    {
      type: OptionType.string,
      name: 'subcommand',
      description: 'on / off / status',
      required: true,
    },
    {
      type: OptionType.string,
      name: 'uid',
      description: 'Target user UID (required for war on)',
      required: false,
    },
    {
      type: OptionType.string,
      name: 'lang',
      description: 'Language code for translation (default: no translation, gali as-is)',
      required: false,
    },
  ],
};

export const onCommand = async ({
  event,
  chat,
  bot,
  native,
  args,
  prefix,
}: AppCtx) => {
  const { sessionId } = native;
  const cmd = ((args as string[])[0] ?? '').toLowerCase();

  if (!sessionId) {
    await chat.replyMessage({ message: '❌ Session ID not found.' });
    return;
  }

  // ── war on <UID> [lang] ────────────────────────────────────────────────────
  if (cmd === 'on') {
    const uid = (args as string[])[1]?.trim();
    // Default lang is empty string — no translation, roasts sent as-is (already Hindi)
    // User can specify a lang code like 'en', 'pa', 'ur', 'tl' etc. for translation
    const lang = (args as string[])[2]?.trim() ?? '';

    if (!uid) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: `❌ UID do: \`${prefix}war on <UID> [langCode]\``,
      });
      return;
    }

    const botId = await bot.getID().catch(() => '');
    if (
      normalizePlatformUserId(native.platform, uid) ===
      normalizePlatformUserId(native.platform, botId)
    ) {
      await chat.replyMessage({ message: '⚠️ Apne aap pe war mode nahi chala sakte!' });
      return;
    }

    addWar(sessionId, uid, lang, native.platform);
    addToWarzone(sessionId, uid, native.platform);

    const langDisplay = lang || 'Hindi (default)';
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: [
        '⚔️ **War mode ON!**',
        `🎯 **Target UID:** \`${uid}\``,
        `🌐 **Language:** ${langDisplay}`,
        `📡 **Scope:** Sabhi groups + inbox (global)`,
        '',
        `_\`${prefix}war off ${uid}\` se band karo._`,
      ].join('\n'),
    });
    return;
  }

  // ── war off [UID] ──────────────────────────────────────────────────────────
  if (cmd === 'off') {
    const uid = (args as string[])[1]?.trim();

    if (uid) {
      // Turn off war for a specific UID
      const removed = removeWar(sessionId, uid, native.platform);
      if (!removed) {
        await chat.replyMessage({ message: `ℹ️ UID \`${uid}\` ke liye war mode active nahi tha.` });
        return;
      }
      removeFromWarzone(sessionId, uid, native.platform);
      await chat.replyMessage({ message: `✅ UID \`${uid}\` ke liye war mode band kar diya.` });
    } else {
      // Turn off ALL wars for this session
      const targets = getAllWarTargets(sessionId);
      if (targets.size === 0) {
        await chat.replyMessage({ message: 'ℹ️ Koi bhi war mode active nahi hai.' });
        return;
      }
      for (const tid of targets.keys()) {
        removeFromWarzone(sessionId, tid, native.platform);
      }
      removeWar(sessionId);
      await chat.replyMessage({ message: `✅ Sabhi war modes band kar diye (${targets.size} target${targets.size !== 1 ? 's' : ''}).` });
    }
    return;
  }

  // ── war status ─────────────────────────────────────────────────────────────
  if (cmd === 'status') {
    const targets = getAllWarTargets(sessionId);
    if (targets.size === 0) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: '😴 Koi war mode active nahi hai.',
      });
      return;
    }

    const lines: string[] = ['⚔️ **Active War Targets:**', ''];
    let i = 1;
    for (const [tid, entry] of targets) {
      const langDisplay = entry.lang || 'Hindi (default)';
      lines.push(`${i}. \`${tid}\` — Lang: ${langDisplay}`);
      i++;
    }
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: lines.join('\n'),
    });
    return;
  }

  // ── help ───────────────────────────────────────────────────────────────────
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message: [
      'ℹ️ **War Command**',
      '',
      `• \`${prefix}war on <UID> [lang]\` — target karo (sabhi groups + inbox)`,
      `• \`${prefix}war off <UID>\` — specific UID ka war band karo`,
      `• \`${prefix}war off\` — sabhi wars band karo`,
      `• \`${prefix}war status\` — active targets dekho`,
      '',
      '_Language codes (optional): en (English), pa (Punjabi), ur (Urdu), tl (Filipino)_',
      '_Bina language diye gali Hindi mein hi aayegi._',
    ].join('\n'),
  });
};
