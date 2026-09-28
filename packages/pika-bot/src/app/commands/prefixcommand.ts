/**
 * .prefixcommand — Per-command / Global Prefix Override
 *
 * Bot Admin can control whether commands need a prefix or not, at two scopes:
 *
 *   Global scope  — .prefixcommand off all  → sare commands bina prefix ke chalenge
 *                   .prefixcommand on  all  → sare commands prefix ke saath chalenge
 *
 *   Single command — .prefixcommand off pair → sirf pair bina prefix ke chalega
 *                    .prefixcommand on  pair → sirf pair prefix ke saath chalega
 *
 * ⚠️  pika command is ALWAYS exempt — it always works without prefix regardless
 *     of any global or per-command override. Its behaviour cannot be changed here.
 *
 * Status / Reset:
 *   .prefixcommand status → current overrides dikhata hai
 *   .prefixcommand reset  → sare overrides hata deta hai (factory defaults)
 *
 * Note: overrides are in-memory and reset on bot restart.
 */

import type { AppCtx } from '@/engine/types/controller.types.js';
import { Role } from '@/engine/constants/role.constants.js';
import { MessageStyle } from '@/engine/constants/message-style.constants.js';
import type { CommandConfig } from '@/engine/types/module-config.types.js';
import { prefixCommandOverride } from '@/engine/modules/prefix/prefix-command-override.lib.js';

export const config: CommandConfig = {
  name: 'prefixcommand',
  aliases: ['cmdprefix', 'prefixcmd'] as string[],
  version: '1.0.0',
  role: Role.BOT_ADMIN,
  author: 'Prince Malhotra',
  description:
    'Individually toggle prefix requirement for any command, or for all commands at once.',
  category: 'Bot Admin',
  usage: '<on|off> <all|commandName> | status | reset',
  cooldown: 3,
  hasPrefix: true,
};

export const onCommand = async ({
  chat,
  args,
  native,
  prefix,
  commands,
}: AppCtx): Promise<void> => {
  const { sessionId } = native;
  if (!sessionId) return;

  const sub = (args[0] ?? '').toLowerCase();

  // ── Status ────────────────────────────────────────────────────────────────
  if (sub === 'status') {
    const { globalMode, commandOverrides } = prefixCommandOverride.getStatus(sessionId);
    const overrideEntries = Object.entries(commandOverrides);

    const lines: string[] = [
      '📋 **PrefixCommand Override Status**',
      '',
      `🌐 **Global mode:** ${globalMode === null ? '`default` (per-command config)' : globalMode === 'off' ? '`OFF` — sab bina prefix ke chalte hain' : '`ON` — sab prefix chahiye'}`,
    ];

    if (overrideEntries.length > 0) {
      lines.push('', '🔧 **Per-command overrides:**');
      for (const [name, mode] of overrideEntries) {
        lines.push(`  • \`${name}\` → ${mode === 'off' ? 'bina prefix' : 'prefix required'}`);
      }
    } else {
      lines.push('', '🔧 **Per-command overrides:** none');
    }

    lines.push('', `💡 **pika** is always exempt (always without prefix).`);

    await chat.replyMessage({ style: MessageStyle.MARKDOWN, message: lines.join('\n') });
    return;
  }

  // ── Reset ────────────────────────────────────────────────────────────────
  if (sub === 'reset') {
    prefixCommandOverride.reset(sessionId);
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: '✅ Sare prefix overrides hata diye. Sab commands apni default setting par wapas aagaye.',
    });
    return;
  }

  // ── on / off ─────────────────────────────────────────────────────────────
  if (sub !== 'on' && sub !== 'off') {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: [
        `❓ **Usage:**`,
        `• \`${prefix}prefixcommand off all\` — sare commands bina prefix ke chalenge`,
        `• \`${prefix}prefixcommand on  all\` — sare commands prefix chahiye`,
        `• \`${prefix}prefixcommand off pair\` — sirf pair bina prefix ke chalega`,
        `• \`${prefix}prefixcommand on  pair\` — sirf pair ko prefix chahiye`,
        `• \`${prefix}prefixcommand status\`  — current overrides dekho`,
        `• \`${prefix}prefixcommand reset\`   — sare overrides hata do`,
        ``,
        `⚠️ **pika** command is always exempt — hamesha bina prefix ke kaam karta hai.`,
      ].join('\n'),
    });
    return;
  }

  const mode = sub as 'on' | 'off';
  const target = (args[1] ?? '').toLowerCase();

  if (!target) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ Target batao: \`${prefix}prefixcommand ${mode} all\` ya \`${prefix}prefixcommand ${mode} <commandName>\``,
    });
    return;
  }

  // ── Global override ───────────────────────────────────────────────────────
  if (target === 'all') {
    prefixCommandOverride.setGlobalMode(sessionId, mode);
    const msg =
      mode === 'off'
        ? '✅ **Global mode OFF** — Ab sare commands bina prefix ke bhi chalenge!\n⚠️ Note: pika pehle jaisa hi rahega.'
        : '✅ **Global mode ON** — Ab sare commands ke liye prefix zaroori hai.\n⚠️ Note: pika pehle jaisa hi rahega (hamesha bina prefix).';
    await chat.replyMessage({ style: MessageStyle.MARKDOWN, message: msg });
    return;
  }

  // ── Per-command override ──────────────────────────────────────────────────
  // Validate that the command actually exists in the registry
  const cmdModule = commands?.get(target);
  if (!cmdModule) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `❌ Command \`${target}\` nahi mila. Naam check karo.`,
    });
    return;
  }

  // Pika is exempt — tell the user and do nothing
  if (prefixCommandOverride.isExempt(target)) {
    await chat.replyMessage({
      style: MessageStyle.MARKDOWN,
      message: `⚠️ \`${target}\` exempt hai — yeh command hamesha bina prefix ke kaam karta hai. Isko change nahi kiya ja sakta.`,
    });
    return;
  }

  prefixCommandOverride.setCommandOverride(sessionId, target, mode);

  const msg =
    mode === 'off'
      ? `✅ \`${target}\` ab **bina prefix** ke bhi chalega.`
      : `✅ \`${target}\` ab **prefix zaroori** hai.`;
  await chat.replyMessage({ style: MessageStyle.MARKDOWN, message: msg });
};
