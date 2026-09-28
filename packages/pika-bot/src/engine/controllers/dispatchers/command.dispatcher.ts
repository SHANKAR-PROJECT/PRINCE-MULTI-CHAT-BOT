/**
 * Command Dispatcher — resolves and executes a single named command.
 *
 * Separated from the message handler so command resolution logic can be tested
 * in isolation without wiring up the full message pipeline.
 *
 * Middleware execution:
 *   1. Options seeded as OptionsMap.empty()
 *   2. validateCommandOptions middleware runs, parsing and validating
 *      required options, replacing ctx.options
 *   3. Final handler executes mod.onCommand with full context
 */

import type {
  CommandMap,
  ParsedCommand,
} from '@/engine/types/controller.types.js';
import type { UnifiedApi } from '@/engine/adapters/models/api.model.js';
import {
  createStateContext,
  createChatContext,
  createButtonContext,
} from '@/engine/adapters/models/context.model.js';
import type { OnCommandCtx } from '@/engine/types/middleware.types.js';
// Platform filter — enforces config.platform[] declared by each command module
import { isPlatformAllowed } from '@/engine/modules/platform/platform-filter.util.js';
// Shared usage guide factory — injected into AppCtx so onCommand handlers can
// call ctx.usage() to display a formatted guide when arguments are invalid/missing.
import { createUsage } from '@/engine/utils/usage.util.js';
import { createCurrenciesContext } from '@/engine/lib/currencies.lib.js';

const DEFAULT_COMMAND_TIMEOUT_MS = 45_000;

function commandTimeoutMs(): number {
  const configured = Number(process.env['COMMAND_TIMEOUT_MS']);
  return Number.isFinite(configured) && configured >= 5_000
    ? configured
    : DEFAULT_COMMAND_TIMEOUT_MS;
}

function withCommandTimeout<T>(
  promise: Promise<T>,
  commandName: string,
): Promise<T> {
  const timeoutMs = commandTimeoutMs();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `Command "${commandName}" timed out after ${Math.round(timeoutMs / 1000)} seconds`,
          ),
        ),
      timeoutMs,
    );
    timer.unref?.();
  });

  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Dispatches a parsed command to its registered module.
 *
 * Steps:
 *   1. Look up command module by parsed.name
 *   2. Create state, command-specific chat context, execute
 *
 * If command module is missing or lacks onCommand handler, returns silently.
 */
export async function dispatchCommand(
  commands: CommandMap,
  parsed: ParsedCommand,
  ctx: OnCommandCtx,
  api: UnifiedApi,
  _threadID: string,
  _prefix: string,
): Promise<void> {
  const mod = ctx.mod;
  if (!mod || typeof mod['onCommand'] !== 'function') return;
  // Respect config.platform[] — silently skip command if the current platform is excluded
  if (!isPlatformAllowed(mod, ctx.native?.platform)) return;

  // State and commandChat built inside the final handler so any ctx mutations
  // applied by earlier middleware (e.g. a future auth middleware attaching a user
  // profile to ctx) are visible when the handler executes.
  const { state } = createStateContext(parsed.name, ctx.event);
  const { button } = createButtonContext(parsed.name, ctx.event);
  // Command-name-aware chat context resolves bare button IDs to "commandName:buttonId"
  // callback payloads at dispatch time so button handlers route back to the right command.
  const commandChat = createChatContext(
    api,
    ctx.event,
    parsed.name,
    (mod['button'] as Record<
      string,
      {
        label?: string;
        style?: import('@/engine/constants/button-style.constants.js').ButtonStyleValue;
        onClick?: (...args: unknown[]) => unknown;
      }
    >) ?? null,
  );

  // Bind the usage guide to this command and the resolved chat context.
  const usage = createUsage(mod, commandChat, _prefix);

  try {
    await withCommandTimeout(
      Promise.resolve(
        (mod['onCommand'] as (ctx: unknown) => Promise<void>)({
          ...ctx,
          args: parsed.args,
          state,
          button,
          chat: commandChat,
          usage,
          session: { id: '', context: {} },
          emoji: '',
          messageID: (ctx.event['messageID'] as string) || '',
          currencies: createCurrenciesContext(
            ctx.native.userId ?? '',
            ctx.native.platform,
            ctx.native.sessionId ?? '',
          ),
        }),
      ),
      parsed.name,
    );
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err);
    ctx.logger.error(`Command "${parsed.name}" failed`, {
      error: errorMessage,
      threadID: _threadID,
      messageID: (ctx.event['messageID'] as string) || '',
    });

    // Never leave a user with silent failure. Keep the response generic so internal
    // stack traces, credentials, and upstream API details are not exposed in chat.
    try {
      await commandChat.replyMessage({
        message:
          `Sorry, "${parsed.name}" abhi complete nahi ho paya. ` +
          `Maine error log kar diya hai—thodi der baad dobara try karo.`,
      });
    } catch (notifyError: unknown) {
      ctx.logger.error(`Could not send failure notice for "${parsed.name}"`, {
        error:
          notifyError instanceof Error
            ? notifyError.message
            : String(notifyError),
      });
    }
  }
}
