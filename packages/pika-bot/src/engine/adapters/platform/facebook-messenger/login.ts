/**
 * Facebook Messenger — Authentication
 *
 * Handles the fca-unofficial login flow using the appstate loaded from the database.
 * Separated from the event listener so login logic can be tested and reused independently
 * (e.g., integration tests that need the raw api).
 *
 * Does NOT start MQTT listening — that is owned exclusively by the platform
 * listener's start() method to prevent competing listeners on the same connection.
 *
 * appstate is stored as JSON.stringify'd text in BotCredentialFacebookMessenger.appstate.
 * JSON.parse() is applied here, keeping the DB column as plain TEXT and the login
 * signature as a simple string — no filesystem access required.
 */

import type { StartBotConfig, StartBotResult } from './types.js';
import type { SessionLogger } from '@/engine/modules/logger/logger.lib.js'; // Relocated module
import { isCookieString, cookiesToAppstate } from './lib/cookiesToAppstate.js';
import { getBannerString } from '@/engine/banner.js';

/**
 * Logs in via fca-unofficial using either:
 *   - An appstate JSON string (classic format: JSON array of {key,value,...} cookies)
 *   - A raw Facebook cookie string (semicolon-separated key=value pairs)
 *
 * Throws (rejects) rather than calling process.exit() so the caller's withRetry
 * loop can handle transient failures without taking the entire process down.
 */
export async function startBot(
  config: StartBotConfig,
  sessionLogger: SessionLogger,
): Promise<StartBotResult> {
  let appState: unknown;
  try {
    if (isCookieString(config.appstate)) {
      // Raw cookie string path — convert to appstate array
      sessionLogger.info('[facebook-messenger] Detected cookie string — converting to appstate...');
      appState = cookiesToAppstate(config.appstate);
    } else {
      // appstate is JSON.stringify'd in the DB — parse it back to the array fca-unofficial expects
      appState = JSON.parse(config.appstate) as unknown;
    }
  } catch (err) {
    sessionLogger.error(
      '[facebook-messenger] Failed to parse credentials from database',
      { error: err },
    );
    throw new Error(
      '[facebook-messenger] Invalid credentials: provide either a valid appstate JSON array ' +
        'or a raw Facebook cookie string containing c_user and xs.',
      { cause: err },
    );
  }

  // Dynamic obscure import prevents tsc from compiling fca-pika-bot's .ts files
  const pkg = 'fca-pika-bot';
  const { fcaInstance } = (await import(pkg)) as any;

  // Obtain the login fn and EventEmitter logger from fcaInstance. emitLogger:true routes all
  // fca internal output through fcaLogger events instead of raw stderr — keeps process output
  // clean and ensures fca login/MQTT messages flow to the dashboard console via SessionLogger.
  const { login, fcaLogger } = fcaInstance({ emitLogger: true });

  // Emit the startup banner to the dashboard console so it appears at the top of
  // every session's log stream. emitRaw() bypasses timestamp/level formatting so
  // the ANSI art renders correctly in the web console via ansi-to-react.
  sessionLogger.emitRaw(getBannerString());
  // Bridge fca structured log entries ({level, message}) to the session-scoped logger so the
  // dashboard console receives the full fca login sequence and MQTT lifecycle output.
  fcaLogger.on('info', (l: { message: string }) =>
    sessionLogger.info(`[facebook-messenger] ${l.message}`),
  );
  fcaLogger.on('warn', (l: { message: string }) =>
    sessionLogger.warn(`[facebook-messenger] ${l.message}`),
  );
  fcaLogger.on('error', (l: { message: string }) =>
    sessionLogger.error(`[facebook-messenger] ${l.message}`),
  );
  fcaLogger.on('log', (l: { message: string }) =>
    sessionLogger.info(`[facebook-messenger] ${l.message}`),
  );

  return new Promise((resolve, reject) => {
    login({ appState }, async (err: any, api: any) => {
      if (err) {
        sessionLogger.error('[facebook-messenger] Login failed', {
          error: err,
        });
        reject(err);
        return;
      }
      api.setOptions({
        listenEvents: true,
        selfListen: false,
        forceLogin: true,
      });

      // extra layer of login validation to ensure the appstate is valid
      await new Promise<void>((r) => {
        api.refreshFb_dtsg?.(
          (_err: unknown, info: { data?: { fb_dtsg?: string } }) => {
            if (!info?.data?.fb_dtsg)
              reject({
                message:
                  'Could not find fb_dtsg in HTML after requesting Facebook.',
              });
            r(undefined);
          },
        );
      });
      sessionLogger.info('[facebook-messenger] Bot initialised successfully!');
      resolve({ api, listener: null });
    });
  });
}
