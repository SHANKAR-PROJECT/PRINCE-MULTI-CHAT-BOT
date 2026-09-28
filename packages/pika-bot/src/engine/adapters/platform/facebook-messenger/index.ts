/**
 * Facebook Messenger Platform Entry Point (fca-unofficial) — Multi-Session Edition
 *
 * Thin orchestration layer — delegates to focused sub-modules:
 *   - types.ts        → shared type definitions (FcaApi, emitter shape)
 *   - login.ts        → authentication and appstate management
 *   - event-router.ts → fca event type → unified emitter event mapping
 *   - wrapper.ts      → UnifiedApi implementation (delegates to lib/)
 *
 * Retry architecture (unified — replaces previous two-loop design):
 *   One managed retry loop via platform-runner.lib.ts handles BOTH startup failures
 *   AND runtime MQTT reconnects.
 *
 *   WHY the previous design was dangerous:
 *     An inner withRetry loop lived inside the MQTT listenMqtt callback. When MQTT
 *     dropped, that inner loop ran concurrently with the outer startup loop — two
 *     parallel calls to startBot() + listen() on the same session, racing to produce
 *     a live connection. This is undefined behavior: zombie MQTT listeners accumulate,
 *     each receiving a duplicate copy of every event.
 *
 *   NEW design — single path:
 *     When the MQTT listener emits a recoverable error after a successful boot, the
 *     handler stops the stale MQTT connection and calls emitter.start(). The runner's
 *     isLocked / isRetrying guards guarantee exactly one retry loop runs per session
 *     key at any moment — no nested loop, no race.
 *
 * Smart restart (isInvalidSession):
 *   Avoids unnecessary re-login when the appstate cookie is still valid.
 *   Full re-login is triggered when: auth error flagged, appstate rotated via dashboard,
 *   or no FcaApi exists yet (first boot). All other restarts reattach the MQTT listener.
 *
 * Emitted events (all payloads: { api: UnifiedApi, event: UnifiedEvent, native }):
 *   'message', 'message_reply', 'message_reaction', 'message_unsend', 'event'
 */

import { EventEmitter } from 'events';
import { existsSync, unlinkSync } from 'fs';
import os from 'os';
import path from 'path';

import type { FacebookMessengerEmitter } from './types.js';
import type { FcaApi } from './types.js';
export type { StartBotConfig, StartBotResult } from './types.js';

import { createLogger, logger } from '@/engine/modules/logger/logger.lib.js';
import { startBot } from './login.js';
import { routeRawEvent, routeBridgeE2EEEvent } from './event-router.js';
// isAuthError: still needed here to classify MQTT callback errors as permanent vs recoverable.
// withRetry: removed — runner (platform-runner.lib.ts) now owns all retry loops.
import { isAuthError } from '@/engine/lib/retry.lib.js';
import { sessionManager } from '@/engine/modules/session/session-manager.lib.js';
// Centralized retry runner — replaces the inline withRetry boilerplate AND the nested
// inner withRetry loop that previously lived inside the MQTT listenMqtt callback.
import { runManagedSession } from '@/engine/lib/platform-runner.lib.js';

import {
  PLATFORM_TO_ID,
  Platforms,
} from '@/engine/modules/platform/platform.constants.js';
import { botRepo } from '@/server/repos/bot.repo.js';
import { env } from '@/engine/config/env.config.js';
import {
  deleteFacebookE2EEDevice,
  getFacebookE2EEDevice,
  saveFacebookE2EEDevice,
} from 'database';
import { decrypt, encrypt } from '@/engine/utils/crypto.util.js';
type FBClient = any;

// Re-export startBot so integration tests can construct FacebookApi directly.
export { startBot };

// ── Listener config ────────────────────────────────────────────────────────────

export interface FbMessengerListenerConfig {
  /** JSON.stringify'd fca-unofficial session cookie blob from the database. */
  appstate: string;
  prefix: string;
  userId: string;
  sessionId: string;
}

// ── Module-level session state registry ───────────────────────────────────────

/**
 * Persists fca-unofficial session state across listener closure recreations.
 *
 * WHY: The slow-path restart (spawnDynamicSession → new closure) produces a brand-new
 * closure where activeFcaApi would always be null, forcing an unnecessary startBot()
 * re-login on every dashboard restart — burning 2 round-trips and risking Meta account
 * suspension even when the session cookie is perfectly valid.
 */
interface FbMessengerSessionState {
  activeFcaApi: FcaApi | null;
  activeAppstate: string | null;
  isInvalidSession: boolean;
  // Stable Facebook numeric user ID (the c_user cookie value) — anchors this state
  // entry to a specific FB account so a reused (userId, sessionId) pair with a
  // different appstate never inherits the FcaApi handle of the previous account.
  fbAccountId: string | null;
}

/**
 * Extracts the Facebook numeric user ID (c_user cookie) from a JSON-serialised
 * fca-unofficial appstate. Returns null when malformed or the cookie is absent.
 *
 * WHY c_user: it is the stable, unique identity for a Facebook account — it never
 * changes across session refreshes (unlike xs, datr, etc.). Including it in the
 * state registry key ensures that swapping appstates (different c_user) on the same
 * system (userId, sessionId) produces a fresh registry entry rather than reusing
 * the API handle from the previous account, preventing cross-account state bleed.
 */
function extractFbAccountId(appstateJson: string): string | null {
  try {
    const cookies = JSON.parse(appstateJson) as Array<{
      key: string;
      value: string;
    }>;
    return cookies.find((c) => c.key === 'c_user')?.value ?? null;
  } catch {
    return null;
  }
}

const sessionStateRegistry = new Map<string, FbMessengerSessionState>();

// ── Platform Listener ──────────────────────────────────────────────────────────

/**
 * Creates a Facebook Messenger platform listener for one account session.
 * Call .start() to log in via fca-unofficial and begin emitting events.
 */
export function createFacebookMessengerListener(
  config: FbMessengerListenerConfig,
): FacebookMessengerEmitter {
  const emitter = new EventEmitter() as FacebookMessengerEmitter;

  let listenerInstances: { stopListeningAsync: () => Promise<void> } | null =
    null;

  const sessionLogger = createLogger({
    userId: config.userId,
    platformId: PLATFORM_TO_ID[Platforms.FacebookMessenger],
    sessionId: config.sessionId,
  });

  // Hoisted to factory scope — constant for the listener's lifetime.
  const smKey = `${config.userId}:${Platforms.FacebookMessenger}:${config.sessionId}`;
  // Parse the stable FB account identity from the initial appstate so the registry key
  // is anchored to the actual Facebook account, not only the system session handle.
  // When credentials are swapped via the dashboard (different c_user in the new
  // appstate), the key changes — the new closure never inherits stale FcaApi state.
  const initialFbAccountId = extractFbAccountId(config.appstate) ?? '';
  // Registry key — includes the FB account identity (c_user) as a discriminator so the
  // same (userId, sessionId) pair with a different appstate always starts fresh.
  const stateKey = `${config.userId}:${config.sessionId}:${initialFbAccountId}`;

  // Reuse existing session state when the closure is recreated (slow-path restart).
  const existingState = sessionStateRegistry.get(stateKey);
  let activeFcaApi: FcaApi | null = existingState?.activeFcaApi ?? null;
  let activeAppstate: string | null = existingState?.activeAppstate ?? null;
  let isInvalidSession: boolean = existingState?.isInvalidSession ?? false;
  // Confirmed FB user ID post-login; validated after startBot() to detect library-level
  // account contamination. Seeds from the initial c_user parse for early validation.
  let activeFbAccountId: string | null =
    existingState?.fbAccountId ?? (initialFbAccountId || null);
  // Hoisted to factory scope so emitter.stop() can call e2eeBridge.stop() — declaring
  // inside boot() would make it inaccessible from the stop closure (different stack frame).
  let e2eeBridge: any = null;
  let bridgeGeneration = 0;
  let flushE2EEDeviceSnapshots: () => Promise<void> = async () => {};
  // Guards the bridge 'bridge_closed' handler: set to true during emitter.stop() so that
  // the close event fired by bridge.stop() never triggers a reconnect loop.
  let isStopping = false;
  // Session health monitor timer — fires every 10 minutes to check whether the FCA
  // session is still healthy by calling getUserInfo on the bot's own account.
  // When the session degrades (cookies partially expired), getUserInfo returns a
  // "User <uid>" fallback string AND Graph API attachment uploads silently fail.
  // Detecting the UID fallback and triggering an automatic re-login is the only
  // reliable way to recover without waiting for a manual dashboard restart.
  let healthCheckTimer: ReturnType<typeof setInterval> | null = null;
  // Tracks whether the FBClient E2EE WebSocket is live. When false (initial failure or
  // disconnect), routeRawEvent falls back to processing MQTT e2ee_message events via the
  // legacy fca API so the bot can still respond even on hosts that block the E2EE WebSocket.
  let e2eeReady = false;

  /** Writes current closure state back to the registry so future closures inherit it. */
  function persistState(): void {
    sessionStateRegistry.set(stateKey, {
      activeFcaApi,
      activeAppstate,
      isInvalidSession,
      fbAccountId: activeFbAccountId,
    });
  }

  /** Clears the health-check interval. Safe to call multiple times. */
  function stopHealthMonitor(): void {
    if (healthCheckTimer) {
      clearInterval(healthCheckTimer);
      healthCheckTimer = null;
    }
  }

  /**
   * Starts a repeating getUserInfo health check on the bot's own account.
   * When the session degrades (cookies partially expired), fca-unofficial's
   * getUserInfo returns a "User <uid>" string instead of the real display name
   * because the underlying Graph API call fails silently. At the same time,
   * ALL attachment uploads (images, audio, video) fail silently too — only plain
   * MQTT text messages still work. Auto-reconnect here restores full functionality
   * without requiring a manual dashboard restart.
   */
  function startHealthMonitor(): void {
    stopHealthMonitor();
    const CHECK_INTERVAL_MS = 10 * 60 * 1000; // every 10 minutes
    healthCheckTimer = setInterval(() => {
      if (!activeFcaApi || isStopping) return;
      const selfId = String(activeFcaApi.getCurrentUserID());
      if (!selfId || selfId === 'undefined' || selfId === '0') return;

      (activeFcaApi as any).getUserInfo(
        [selfId],
        (err: unknown, users: Record<string, { name?: string; firstName?: string }> | undefined) => {
          if (isStopping || !activeFcaApi) return;

          let degraded = false;

          if (err) {
            degraded = true;
            sessionLogger.warn(
              '[facebook-messenger] Health check: getUserInfo threw — session may be degraded',
              { error: err },
            );
          } else {
            const name = users?.[selfId]?.name ?? users?.[selfId]?.firstName ?? '';
            // "User 615912813388830" pattern — FCA fallback when session cookies are stale
            if (!name || /^User \d+$/.test(name)) {
              degraded = true;
              sessionLogger.warn(
                `[facebook-messenger] Health check: getUserInfo returned UID fallback name "${name}" — session degraded, reconnecting...`,
              );
            } else {
              sessionLogger.debug(
                `[facebook-messenger] Health check OK — name resolved: "${name}"`,
              );
            }
          }

          if (degraded) {
            stopHealthMonitor();
            isInvalidSession = true;
            // DO NOT null activeFcaApi here — keep the stale-but-alive handle so that
            // bridge events arriving during the re-login window are not dropped.
            // boot() will replace activeFcaApi with a fresh one once startBot() completes.
            // Nulling it pre-emptively causes "activeFcaApi is null — dropping event"
            // spam on servers (like Render) where Facebook's Graph API is rate-limited
            // but MQTT (and E2EE bridge) remains fully functional during re-login.
            persistState();
            void sessionManager.markInactive(smKey);
            // Tear down MQTT then re-enter the runner — same pattern as the auth-error path.
            const prev = listenerInstances;
            listenerInstances = null;
            void (async () => {
              try {
                if (prev) await prev.stopListeningAsync();
              } catch {
                /* non-fatal */
              }
              void emitter.start();
            })();
          }
        },
      );
    }, CHECK_INTERVAL_MS);
  }

  emitter.start = async (): Promise<void> => {
    /**
     * Tears down the MQTT listener between retry attempts.
     * Called by runManagedSession before each non-first attempt — never directly.
     * activeFcaApi is intentionally preserved so boot() can reattach without re-login
     * when the appstate cookie is still valid.
     */
    const cleanup = async (): Promise<void> => {
      stopHealthMonitor();
      if (listenerInstances) {
        await listenerInstances.stopListeningAsync();
        listenerInstances = null;
      }
    };

    /**
     * Platform-specific boot routine. Called once per retry attempt under markLocked.
     * markActive is NOT called here — runManagedSession calls it after boot() resolves.
     */
    const boot = async (): Promise<void> => {
      // A fresh start() always supersedes any prior stop() — reset so onEvent reconnect logic works normally.
      isStopping = false;
      // Dynamic import: wrapper.js pulls in all lib/* files which may fail at
      // evaluation time — deferring keeps module load safe.
      const { createFacebookApi } = await import('./wrapper.js');
      sessionLogger.info('[facebook-messenger] Starting Listener...');

      let appstate = config.appstate;
      let prefix = config.prefix;

      // WHY: Refresh credentials before every attempt so credential-update
      // auto-restarts always use the latest appstate from the database.
      const refreshConfig = async () => {
        const botDetail = await botRepo.getById(
          config.userId,
          config.sessionId,
        );
        if (botDetail) {
          appstate = (botDetail.credentials as any).appstate ?? appstate;
          prefix = botDetail.prefix ?? prefix;
        }
      };
      await refreshConfig();

      // Smart restart gate — only call startBot() when strictly required.
      const appstateChanged =
        activeAppstate !== null && appstate !== activeAppstate;
      const needsLogin =
        isInvalidSession || appstateChanged || activeFcaApi === null;

      if (needsLogin) {
        if (isInvalidSession) {
          sessionLogger.info(
            '[facebook-messenger] Re-login required — previous session was flagged invalid',
          );
        } else if (appstateChanged) {
          sessionLogger.info(
            '[facebook-messenger] Re-login required — appstate updated via dashboard',
          );
        } else {
          sessionLogger.info(
            '[facebook-messenger] No existing session — initial login',
          );
        }
        const { api } = await startBot({ appstate }, sessionLogger);
        // Identity validation — confirm the logged-in account matches the expected FB
        // identity. fca-cat-bot maintains module-level MQTT state; a concurrent login()
        // for a different account can silently overwrite the internal connection context,
        // merging this session onto another account's transport (the root cause of the
        // 3-sessions-into-1-account collision). Throwing here keeps the runner's retry
        // loop as the sole recovery path — no zombie sessions can accumulate.
        const loggedInId = String(api.getCurrentUserID());
        if (activeFbAccountId !== null && loggedInId !== activeFbAccountId) {
          sessionLogger.error(
            `[facebook-messenger] Identity mismatch: expected fbAccountId=${activeFbAccountId}` +
              ` but api.getCurrentUserID()=${loggedInId}` +
              ` — library-level contamination detected; forcing re-login on retry.`,
          );
          isInvalidSession = true;
          activeFcaApi = null;
          persistState();
          throw new Error(
            `[facebook-messenger] FB account identity mismatch:` +
              ` expected ${activeFbAccountId}, got ${loggedInId}`,
          );
        }
        // Confirm and persist identity. Also seeds activeFbAccountId for sessions where
        // the initial c_user parse returned null (non-standard appstate format).
        activeFbAccountId = loggedInId;
        activeFcaApi = api;
        activeAppstate = appstate;
        isInvalidSession = false;
        persistState();
      } else {
        sessionLogger.info(
          '[facebook-messenger] Session intact — reattaching MQTT listener without re-login',
        );
      }

      // reconnecting flag deduplicates burst MQTT errors — only one restart races at a time.
      let reconnecting = false;
      // Tracks whether MQTT has fired 'connect'. Pre-connect recoverable errors must reject
      // boot() — void emitter.start() is a no-op while isRetrying is true inside the runner,
      // so without this flag the Promise would hang indefinitely on a pre-connect network fault.
      let mqttConnected = false;

      const listen = (fcaApi: FcaApi): Promise<void> => {
        return new Promise<void>((resolve, reject) => {
          listenerInstances = fcaApi.listenMqtt((err, rawEvent, state) => {
            if (err) {
              sessionLogger.error('[facebook-messenger] MQTT error', {
                    error: err,
                  });

                  // Auth errors from MQTT (e.g. account_inactive / not_logged_in) mean the
                  // fca-unofficial session cookie was invalidated server-side. Flag for
                  // re-login so the next boot() calls startBot() for a fresh fca login.
                  // Pre-connect: boot() is still pending — reject with a retryable error so
                  // the runner's backoff loop picks it up. Post-connect: boot() already
                  // resolved and reject() is a no-op — re-enter the runner via emitter.start()
                  // so the managed retry fires just like Discord, Telegram, and Facebook Page.
                  // WHY NOT reject(err): the raw auth error causes shouldRetry → isAuthError
                  // to return false, permanently halting the runner — no recovery ever
                  // occurs even though a new fca-unofficial login would succeed.
                  if (isAuthError(err)) {
                    sessionLogger.error(
                      '[facebook-messenger] MQTT auth error — session flagged for re-login on next retry',
                  { error: err },
                );
                isInvalidSession = true;
                // Null before persistState() so the registry snapshot also carries null,
                // giving a belt-and-suspenders guarantee that needsLogin evaluates true
                    // on the next boot() even if isInvalidSession were somehow cleared.
                    activeFcaApi = null;
                    persistState(); // saves isInvalidSession=true and activeFcaApi=null
                    void sessionManager.markInactive(smKey);
                    if (!mqttConnected) {
                      // Pre-connect: boot() Promise is still pending — reject with a retryable
                      // error so the platform runner's exponential-backoff loop picks it up.
                      reject(
                        new Error(
                          '[facebook-messenger] MQTT session inactive — re-login scheduled for next retry',
                        ),
                      );
                    } else {
                      // Post-connect: boot() already resolved; runner has no pending Promise.
                      // Re-enter the runner manually — isInvalidSession=true + activeFcaApi=null
                      // (set above) guarantee the next boot() triggers a full startBot() re-login
                      // instead of the fast-path MQTT reattach. Mirrors the recoverable-error
                      // post-connect restart pattern on the lines below.
                      const prev = listenerInstances;
                      listenerInstances = null;
                      void (async () => {
                        try {
                          if (prev) await prev.stopListeningAsync();
                        } catch {
                          /* non-fatal — proceed to restart regardless */
                        }
                        void emitter.start();
                      })();
                    }
                    return;
                  }

                  // Burst-error guard — only one reconnect attempt in flight at a time.
              if (reconnecting) return;
              reconnecting = true;

              sessionLogger.info(
                '[facebook-messenger] MQTT error — triggering managed restart...',
              );

              // Stop the stale MQTT connection then re-enter the centralized runner.
              // The runner provides exponential backoff with isRetrying / isLocked guards —
              // no nested withRetry needed here, eliminating the zombie-listener risk.
              const prev = listenerInstances;
              listenerInstances = null;
              void (async () => {
                try {
                  if (prev) await prev.stopListeningAsync();
                } catch {
                  /* non-fatal — proceed to restart regardless */
                }
                reconnecting = false;
                // Pre-connect error: the Promise is still pending and void emitter.start()
                // would be silently dropped (isRetrying = true). Reject boot() so the runner's
                // retry loop picks it up with backoff from a clean state.
                // Post-connect: MQTT disconnected after a live session — re-enter the runner
                // for normal reconnection as before.
                if (!mqttConnected) {
                  reject(err);
                } else {
                  void emitter.start();
                }
              })();
              return;
            }

            // MQTT lifecycle state changes (connect, disconnect, close, error) are delivered
            // as the third argument — log for operational visibility and return.
            if (state) {
              sessionLogger.info(
                `[facebook-messenger] MQTT state: ${state.type}`,
                { mqttState: state },
              );
              // Resolve once MQTT confirms the connection is live — boot() returns only after
              // the transport is established, making the session startup strictly sequential.
              // runManagedSession calls markActive AFTER boot() resolves, so the dashboard
              // never shows the session as online before events can actually flow.
              if (state.type === 'connect') {
                mqttConnected = true;
                resolve();
                return;
              }
              // 'close', 'disconnect' and 'error' state types signal the MQTT transport has dropped
              // without an error object — fca-unofficial fires these when the server closes
              // the connection cleanly (e.g. idle timeout, server-side restart, network cut).
              // Without this branch the session silently dies because the error path never
              // fires: fca delivers state transitions as the third callback argument, not err.
              if (state.type === 'close' || state.type === 'disconnect' || state.type == 'error') {
                // isStopping is set by emitter.stop() before calling stopListeningAsync() —
                // stopListeningAsync() triggers a 'close' callback as part of teardown, so
                // this guard prevents a reconnect loop from racing the deliberate stop sequence.
                if (isStopping) return;
                // Burst guard — only one reconnect in flight at a time; mirrors the error path.
                if (reconnecting) return;
                reconnecting = true;
                sessionLogger.info(
                  `[facebook-messenger] MQTT ${state.type} — triggering managed restart...`,
                );
                const prev = listenerInstances;
                listenerInstances = null;
                void (async () => {
                  try {
                    if (prev) await prev.stopListeningAsync();
                  } catch {
                    /* non-fatal — proceed to restart regardless */
                  }
                  reconnecting = false;
                  // Pre-connect close/disconnect: boot() Promise is still pending — reject so
                  // the runner's retry loop picks it up with exponential backoff rather than
                  // hanging indefinitely on an unresolved Promise.
                  // Post-connect close/disconnect: MQTT dropped after a live session — re-enter
                  // the centralized runner for normal managed reconnection with backoff.
                  if (!mqttConnected) {
                    reject(new Error(`MQTT ${state.type} before connection established`));
                  } else {
                    void emitter.start();
                  }
                })();
              }
              return;
            }

            const apiWrapper = createFacebookApi(
              fcaApi,
              config.sessionId,
              config.userId,
            );
            // Use Object.defineProperty so e2eeBridge is read at event-dispatch time
            // (not at construction time). This means join/leave event handlers that
            // fire after the bridge is ready will get the live bridge reference even
            // though the MQTT callback was registered before the bridge was initialised.
            const native = Object.defineProperty(
              {
                userId: config.userId,
                sessionId: config.sessionId,
                platform: Platforms.FacebookMessenger,
                api: fcaApi,
                event: rawEvent,
                fbAccountId: activeFbAccountId,
                fbClient: null,
              },
              'e2eeBridge',
              { get: () => e2eeBridge, enumerable: true, configurable: true },
            );

            // Guard routeRawEvent so a malformed payload never throws through fca-unofficial's
            // synchronous callback and silently kills the entire MQTT connection.
            try {
              routeRawEvent(rawEvent, apiWrapper, native, emitter, prefix, e2eeReady,
                (msg) => sessionLogger.warn(msg));
            } catch (routeErr) {
              sessionLogger.error(
                '[facebook-messenger] routeRawEvent failed (event dropped)',
                { error: routeErr },
              );
            }
          });
        }); // closes new Promise<void>((resolve, reject))
      };

      // start() is the sole owner of the MQTT listener — startBot() deliberately does NOT
      // call listenMqtt so there is exactly one listener on the connection at all times.
      await listen(activeFcaApi!);

      // ── Session health monitor ────────────────────────────────────────────────
      // Starts AFTER MQTT is confirmed live. Periodically calls getUserInfo on the
      // bot's own account. If the session has degraded (cookies partially expired),
      // getUserInfo returns "User <uid>" — at which point all Graph API attachment
      // uploads also fail silently. Detecting this early and triggering a re-login
      // restores image/audio/video sends without a manual dashboard restart.
      startHealthMonitor();

      // ── Go Bridge E2EE Session ────────────────────────────────────────────────
      // Replaces legacy FBClient (fca-cat-bot) for E2EE handling.
      // The Go binary (fbchat-bridge-e2ee) uses mautrix/meta + whatsmeow and correctly
      // handles BOTH DM and Group E2EE (Labyrinth/Signal protocol) without the
      // SenderKeyDistributionMessage errors and reconnect loops that plagued FBClient.
      if (env.FCA_ENABLE_E2EE) {
        // Dynamic import keeps the module path opaque to tsc so it won't traverse
        // the file and hit import.meta.url resolution at compile time.
        const bridgeMod = './lib/e2ee-bridge-client.js';
        const { E2EEBridgeClient, cookiesFromAppstate, BRIDGE_BINARY_PATH } = (await import(bridgeMod)) as any;

        // Skip E2EE entirely if the Go binary is absent (e.g. Replit dev environment
        // where the binary is .gitignored and must be compiled locally).
        // This prevents the uncaught ENOENT spawn error and the infinite backoff loop.
        if (!existsSync(BRIDGE_BINARY_PATH as string)) {
          sessionLogger.warn(
            '[facebook-messenger] Go bridge binary not found — E2EE disabled.' +
            ' Build the binary with: cd packages/pika-bot/bridge-e2ee && go build -o ../build/fbchat-bridge-e2ee .',
          );
          // Skip all E2EE setup below
        } else {

        // Prevents concurrent bridge reconnect attempts — mirrors the MQTT reconnecting flag.
        let bridgeReconnecting = false;
        // Counts consecutive reconnect attempts — resets to 0 on success.
        // Used to compute exponential backoff delays between retries.
        let bridgeRetryCount = 0;

        /**
         * Returns true when the bridge error message indicates an authentication
         * failure (expired access token, invalid credentials, etc.).
         */
        const isBridgeAuthError = (msg: string): boolean => {
          const lower = msg.toLowerCase();
          return (
            lower.includes('access token') ||
            lower.includes('not logged in') ||
            lower.includes('login') ||
            lower.includes('unauthorized') ||
            lower.includes('invalid token') ||
            lower.includes('credentials') ||
            lower.includes('auth')
          );
        };

        /**
         * Spawn a FRESH Go bridge binary each time — the stopped instance cannot be
         * restarted (the process is dead). Re-instantiating is the only safe recovery path.
         *
         * Initialization sequence:
         *   1. newClient  — configure cookies + platform
         *   2. connect    — establish LightSpeed socket (receives regular + E2EE messages)
         *   3. connectE2EE — register Signal/Noise E2EE device (Labyrinth key exchange)
         */
         // ── Device persistence ────────────────────────────────────────────────
        // Store the E2EE Signal device state in a temp file keyed by sessionId.
        // On every bridge restart the bridge reads this file and reconnects as the
        // SAME registered device — no re-registration, no key loss, no "silent DM"
        // window while senders re-fetch device keys. File lives in the OS temp dir
        // so it persists across bridge crashes within the same deployment/container.
        // Declared in the outer boot() scope so auth-error catch blocks can delete
        // the stale file and force fresh Signal registration on the next attempt.
         const deviceDataPath = path.join(
          os.tmpdir(),
          `e2ee-device-${config.sessionId}.json`,
        );
         const useMongoDeviceState = env.DATABASE_TYPE === 'mongodb';
         let restoredDeviceData: string | undefined;
         let latestDeviceRevision = 0;
         let snapshotWriteChain = Promise.resolve();
         flushE2EEDeviceSnapshots = async () => {
           await snapshotWriteChain;
         };
         if (useMongoDeviceState) {
           const snapshot = await getFacebookE2EEDevice(config.userId, config.sessionId);
           if (snapshot) {
             restoredDeviceData = decrypt(snapshot.deviceData);
             latestDeviceRevision = snapshot.revision;
           }
         }

        const initializeBridge = async (): Promise<void> => {
          if (e2eeBridge) {
            await (e2eeBridge as any).stop();
            e2eeBridge = null;
          }
          const currentBridgeGeneration = ++bridgeGeneration;

          const cookies = cookiesFromAppstate(appstate) as Record<string, string>;
          const client = new E2EEBridgeClient() as any;

          // Route incoming bridge events → unified emitter.
          // 'e2eeMessage' and 'e2eeReaction' are routed to the unified message pipeline.
           // Device snapshots are consumed here and never logged. Other lifecycle events
           // remain intentionally internal to the bridge.
          client.on('bridge_event', (evt: any) => {
            if (
              currentBridgeGeneration !== bridgeGeneration ||
              (isStopping && evt.type !== 'deviceDataChanged')
            ) return;

             if (evt.type === 'deviceDataChanged') {
               const deviceData = typeof evt.data?.deviceData === 'string' ? evt.data.deviceData : '';
               if (!deviceData) return;
               let revision = Number(evt.data?.revision ?? 0);
               try {
                 const snapshotData = JSON.parse(deviceData) as { revision?: unknown };
                 if (Number.isSafeInteger(snapshotData.revision)) {
                   revision = Math.max(revision, Number(snapshotData.revision));
                 }
               } catch {
                 return;
               }
               if (!Number.isSafeInteger(revision) || revision <= latestDeviceRevision) return;
               snapshotWriteChain = snapshotWriteChain
                 .then(async () => {
                    if (
                      currentBridgeGeneration !== bridgeGeneration ||
                      revision <= latestDeviceRevision
                    ) return;
                   for (let attempt = 0; attempt < 3; attempt += 1) {
                     try {
                       await saveFacebookE2EEDevice(config.userId, config.sessionId, {
                         deviceData: encrypt(deviceData),
                         revision,
                       });
                        latestDeviceRevision = Math.max(latestDeviceRevision, revision);
                       return;
                     } catch {
                       if (attempt === 2) throw new Error('Facebook E2EE snapshot persistence failed.');
                       await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
                     }
                   }
                 })
                 .catch(() => {
                   sessionLogger.warn('[facebook-messenger] Could not persist an E2EE snapshot to MongoDB; a later snapshot will retry.');
                 });
               return;
             }


            try {
              const fcaApi = activeFcaApi;
              if (!fcaApi) {
                sessionLogger.warn(
                  '[facebook-messenger] Bridge event arrived but activeFcaApi is null — dropping event',
                );
                return;
              }

              // Filter bot's own messages emitted back by the bridge (e.g. echo from sendE2EEMessage).
              // senderID is the Facebook UID of the sender; skip if it matches the bot's account.
              if (evt.type === 'e2eeMessage' && activeFbAccountId) {
                const evtSenderId = String((evt.data as any)?.senderId ?? '');
                if (evtSenderId === activeFbAccountId) {
                  return;
                }
              }

              const apiWrapper = createFacebookApi(
                fcaApi,
                config.sessionId,
                config.userId,
              );
              const native = {
                userId: config.userId,
                sessionId: config.sessionId,
                platform: Platforms.FacebookMessenger,
                api: fcaApi,
                fbClient: null,
                event: evt,
                fbAccountId: activeFbAccountId,
              };
              routeBridgeE2EEEvent(evt, apiWrapper, native, emitter, prefix, client);
            } catch (routeErr) {
              sessionLogger.error(
                '[facebook-messenger] Bridge routeBridgeE2EEEvent failed',
                { error: routeErr },
              );
            }
          });

          // Binary exited — schedule a reconnect with exponential backoff.
          //
          // WHY not permanent failure on auth error:
          //   The Go bridge derives an access token from session cookies on each connect().
          //   When that token expires mid-session the bridge crashes — BUT the underlying
          //   Facebook session (xs/c_user cookies) usually remains valid. Re-connecting
          //   with the same (or updated) appstate typically yields a fresh token.
          //   We always call refreshConfig() before each attempt so any credential update
          //   via the dashboard is picked up automatically without a full bot restart.
          //
          // Backoff schedule: 10s → 30s → 2m → 5m → 15m → 30m (capped, runs indefinitely)
          const BRIDGE_RETRY_DELAYS = [10_000, 30_000, 120_000, 300_000, 900_000, 1_800_000];
          client.on('bridge_closed', ({ code }: { code: number | null }) => {
            if (isStopping) return;
            if (bridgeReconnecting) return;
            bridgeReconnecting = true;
            e2eeReady = false;
            bridgeRetryCount++;
            const delay = BRIDGE_RETRY_DELAYS[Math.min(bridgeRetryCount - 1, BRIDGE_RETRY_DELAYS.length - 1)] ?? 1_800_000;
            sessionLogger.warn(
              `[facebook-messenger] Go bridge exited (code=${code ?? 'null'}) — attempt ${bridgeRetryCount} in ${delay / 1000}s...`,
            );
            void (async () => {
              await new Promise<void>((r) => setTimeout(r, delay));
              if (isStopping) { bridgeReconnecting = false; return; }
              try {
                // Always pull latest appstate from DB — picks up any credential update via dashboard
                await refreshConfig();
                e2eeBridge = null;
                await initializeBridge();
                e2eeReady = true;
                bridgeRetryCount = 0; // reset backoff on success
                sessionLogger.info('[facebook-messenger] Go bridge reconnection successful');
              } catch (reconnectErr) {
                const reconnectMsg = reconnectErr instanceof Error ? reconnectErr.message : String(reconnectErr);
                if (isBridgeAuthError(reconnectMsg)) {
                  // Delete stale device file — force fresh Signal registration on next retry.
                   if (useMongoDeviceState) {
                     bridgeGeneration += 1;
                     await snapshotWriteChain;
                     await deleteFacebookE2EEDevice(config.userId, config.sessionId);
                     restoredDeviceData = undefined;
                     latestDeviceRevision = 0;
                   } else {
                     try { unlinkSync(deviceDataPath); } catch { /* file already gone — no-op */ }
                   }
                  sessionLogger.warn(
                    `[facebook-messenger] Go bridge auth error (token expired): ${reconnectMsg}` +
                    ` — falling back to MQTT. Update appstate cookies to restore E2EE.`,
                  );
                } else {
                  sessionLogger.error(
                    `[facebook-messenger] Go bridge reconnection failed: ${reconnectMsg}`,
                  );
                }
              } finally {
                bridgeReconnecting = false;
              }
            })();
          });

           const { userId: _bridgeUserId } = await (client.connect(
             cookies,
             useMongoDeviceState ? undefined : deviceDataPath,
             useMongoDeviceState ? restoredDeviceData : undefined,
             useMongoDeviceState,
           ) as Promise<{ userId: string }>);
          sessionLogger.info(
            `[facebook-messenger] Go bridge connected (userId=${_bridgeUserId}) — ` +
             `device state: ${useMongoDeviceState ? 'database-backed' : existsSync(deviceDataPath) ? `persisted (${deviceDataPath})` : 'fresh registration'}`,
          );
          e2eeBridge = client;
        };

        try {
          await initializeBridge();
          e2eeReady = true;
          bridgeRetryCount = 0;
          sessionLogger.info('[facebook-messenger] Go bridge E2EE connection established');
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          e2eeReady = false;
          if (isBridgeAuthError(message)) {
            // Delete stale device file — Facebook rejected the session, so the existing
            // Signal registration is no longer valid. Fresh registration on next attempt
            // avoids sending stale device keys that Facebook ignores.
           if (useMongoDeviceState) {
             bridgeGeneration += 1;
             await snapshotWriteChain;
             await deleteFacebookE2EEDevice(config.userId, config.sessionId);
             restoredDeviceData = undefined;
             latestDeviceRevision = 0;
           } else {
             try { unlinkSync(deviceDataPath); } catch { /* file already gone — no-op */ }
           }
            // Route to the global Winston logger (NOT sessionLogger) so this appears
            // in the server terminal but is INVISIBLE in the dashboard console.
            // The MQTT fallback already handles all messages — nothing actionable for the user here.
            logger.warn(
              `[facebook-messenger] Go bridge E2EE auth error (token expired): ${message}` +
              ` — falling back to MQTT. Update appstate cookies to restore E2EE.`,
            );
          } else {
            sessionLogger.warn(
              `[facebook-messenger] Go bridge E2EE connection failed: ${message}` +
              ` — falling back to MQTT path for e2ee_message events`,
            );
          }
        }
        } // end else (binary exists)
      }
    };

    sessionLogger.info('[facebook-messenger] Listener active');
    // markActive NOT called here — runManagedSession calls it after boot() returns.

    await runManagedSession({
      smKey,
      sessionLogger,
      label: '[facebook-messenger]',
      boot,
      cleanup,
    });
  };

  emitter.stop = async (_signal?: string): Promise<void> => {
    if (sessionManager.isLocked(smKey)) return;
    sessionManager.markLocked(smKey);
    try {
      sessionLogger.info('[facebook-messenger] Stopping Listener...');
      // Cancel the health-check interval so it never fires after teardown.
      stopHealthMonitor();
      // Set before fbClient.disconnect() — the disconnect call synchronously fires onEvent callbacks
      // ('error', 'disconnected') which must not attempt reconnection during deliberate teardown.
      isStopping = true;
      // Stop the Go bridge binary before tearing down MQTT — ensures the
      // bridge process exits cleanly and no orphaned child processes are left.
      if (e2eeBridge) {
        const bridge = e2eeBridge;
        e2eeBridge = null;
        await bridge.stop();
      }
      await flushE2EEDeviceSnapshots();
      bridgeGeneration += 1;
      // Only tear down the MQTT listener — activeFcaApi is intentionally preserved in the
      // registry so a subsequent start() (dashboard Restart, process restart) can reattach
      // without re-login when the session cookie is still valid.
      if (listenerInstances) await listenerInstances.stopListeningAsync();
      listenerInstances = null;
    } finally {
      sessionManager.markUnlocked(smKey);
    }
  };

  return emitter;
}
