/**
 * /autoconvo — AutoConvo War Mode
 *
 * Bot khud defend karta hai jab koi use gaali deta hai.
 * Admin / Bot Admin ko immunity hai — unki gaali se war mode trigger nahi hoga.
 *
 * Usage:
 *   autoconvo off     — force stop war mode
 *   autoconvo status  — current status dekho
 *
 * Auto-trigger: koi non-admin user bot ko gaali de + bot ka naam le ya bot ko reply kare
 *               → war mode ON automatically (command ki zaroorat nahi)
 *
 * Stop conditions:
 *   - Target "sorry bot" / "maafi" / "sorry" bole
 *   - Admin "ruk ja" / "band kar" / "stop" bole
 *   - Admin .autoconvo off chalaaye
 *
 * Credit: SHANKAR SIR concept | Adapted by Prince Malhotra
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import {
  autoConvoState,
  autoConvoKey,
  stopAutoConvo,
} from '@/app/lib/autoconvo-state.lib.js';

export const config: CommandConfig = {
  name: 'autoconvo',
  aliases: ['warmode', 'convo'] as string[],
  version: '1.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description:
    'AutoConvo war mode — koi bot ko gaali de to bot automatic defend karta hai. Admin ko immunity hai.',
  category: 'Bot Admin',
  usage: 'autoconvo [off|status]',
  cooldown: 3,
  hasPrefix: true,
};

export const onCommand = async ({
  chat,
  native,
  args,
  prefix,
}: AppCtx): Promise<void> => {
  const { sessionId } = native;
  if (!sessionId) return;

  const sub = (args[0] ?? '').toLowerCase();

  // ── Force stop ────────────────────────────────────────────────────────────
  if (sub === 'off') {
    const entry = autoConvoState.get(autoConvoKey(sessionId));
    if (!entry) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: 'ℹ️ AutoConvo war mode abhi active hi nahi hai. 😄',
      });
      return;
    }
    stopAutoConvo(sessionId, native.platform);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '✅ AutoConvo war mode band kar diya. Bot ab chup rahega. 🙂',
    });
    return;
  }

  // ── Status ────────────────────────────────────────────────────────────────
  if (sub === 'status') {
    const entry = autoConvoState.get(autoConvoKey(sessionId));
    if (!entry) {
      await chat.replyMessage({
        style: MessageStyle.MARKDOWN,
        message: '😴 AutoConvo war mode abhi **OFF** hai.',
      });
      return;
    }
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message:
        `⚡ **AutoConvo war mode ACTIVE hai**\n` +
        `👤 Target UID: \`${entry.targetUID}\`\n` +
        `💬 Thread ID: \`${entry.threadID}\``,
    });
    return;
  }

  // ── Help ──────────────────────────────────────────────────────────────────
  await chat.replyMessage({
    style: MessageStyle.MARKDOWN,
    message:
      `❓ **AutoConvo commands:**\n` +
      `• \`${prefix}autoconvo off\` — war mode force band karo\n` +
      `• \`${prefix}autoconvo status\` — status dekho\n\n` +
      `💡 **Auto-trigger:** Koi user bot ko gaali de + bot ka naam le ya bot ko reply kare to war mode khud ON ho jaata hai.\n` +
      `🛡️ **Admin immunity:** Bot Admin / Owner ko gaali dene se war mode trigger nahi hoga.`,
  });
};
