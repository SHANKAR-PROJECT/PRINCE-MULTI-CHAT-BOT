/**
 * E2EE Convo Controller
 *
 * Manages per-user Facebook Messenger loop-message jobs.
 * Each job runs in the background and streams live logs to the
 * authenticated user's Socket.IO room: `e2ee-convo:{userId}`.
 *
 * Endpoints:
 *   POST /api/v1/e2ee-convo/start   — launch a new job
 *   POST /api/v1/e2ee-convo/stop    — cancel the running job
 *   GET  /api/v1/e2ee-convo/status  — query running state
 */

import type { Request, Response } from 'express';
import { requireSession } from '@/server/validators/auth-session.validator.js';
import { getSocketIO } from '@/server/socket/socket.lib.js';

// ── Types ────────────────────────────────────────────────────────────────────

export interface E2EEConvoStartDto {
  uid: string;
  name: string;
  /** One message per element — {name} placeholder is supported */
  messages: string[];
  /** Raw Facebook cookie array (already parsed JSON) */
  appstate: unknown[];
  useE2EE: boolean;
  /**
   * When true, Signal sessions for the recipient's devices are cleared after
   * each successful E2EE send. This forces the next message to be sent as a
   * PreKeySignalMessage ("pkmsg") rather than a ratcheted WhisperMessage
   * ("msg"). Facebook's E2EE server only delivers "pkmsg" session-initiation
   * messages to new/unaccepted conversations; subsequent "msg" messages are
   * held until the recipient accepts. Resetting sessions makes every send a
   * fresh session initiation so all messages are delivered.
   */
  freshSessionPerMessage: boolean;
  delayMs: number;
  loop: boolean;
  /** 0 = unlimited */
  maxMessages: number;
}

interface ActiveJob {
  stopped: boolean;
  sentCount: number;
}

// ── In-process job registry ───────────────────────────────────────────────────

const activeJobs = new Map<string, ActiveJob>();

// ── Socket helpers ────────────────────────────────────────────────────────────

function emitLog(userId: string, message: string) {
  const io = getSocketIO();
  io?.to(`e2ee-convo:${userId}`).emit('e2ee-convo:log', {
    message,
    timestamp: Date.now(),
  });
}

function emitDone(userId: string, sentCount: number) {
  const io = getSocketIO();
  io?.to(`e2ee-convo:${userId}`).emit('e2ee-convo:done', { sentCount });
}

function emitStatus(userId: string, running: boolean, sentCount: number) {
  const io = getSocketIO();
  io?.to(`e2ee-convo:${userId}`).emit('e2ee-convo:status', {
    running,
    sentCount,
  });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Races a promise against a timeout. Throws if the promise does not settle
 * within `ms` milliseconds. This prevents fbClient.sendMessage from hanging
 * indefinitely when the E2EE socket drops mid-session (e.g. getDeviceList
 * awaiting a response frame that will never arrive on the closed socket).
 */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${ms}ms`)),
      ms,
    );
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

const E2EE_SEND_TIMEOUT_MS = 20_000;
const E2EE_RECONNECT_AFTER_FAILURES = 3;

// ── Background loop ───────────────────────────────────────────────────────────

/**
 * Clears only the recipient's Signal sessions from the E2EE client's
 * in-memory DeviceStore, forcing the next sendMessage call to re-establish
 * sessions and send a PreKeySignalMessage ("pkmsg") rather than a ratcheted
 * WhisperMessage ("msg"). Returns the number of sessions cleared.
 *
 * Facebook's E2EE gateway only delivers "pkmsg" session-initiation frames to
 * new or unaccepted conversations. By clearing recipient sessions after each
 * send we ensure every message arrives as a fresh session initiation.
 */
function clearRecipientSessions(fbClient: any, recipientUid: string): number {
  const store = fbClient?.activeDeviceStore;
  const sessions: Map<string, unknown> = store?.sessions;
  if (!(sessions instanceof Map)) return 0;

  let cleared = 0;
  // Session keys are ProtocolAddress.toString() — "<userId>.<deviceId>" or
  // "<userId>:<deviceId>".  We delete every key whose user-id portion matches
  // the recipient (non-self devices).
  for (const key of sessions.keys()) {
    // key looks like "61586998505928.22" or "61586998505928:22"
    const sep = key.indexOf('.') !== -1 ? '.' : ':';
    const userPart = key.split(sep)[0];
    if (userPart === recipientUid) {
      sessions.delete(key);
      cleared++;
    }
  }
  return cleared;
}

async function runLoop(
  userId: string,
  cfg: E2EEConvoStartDto,
  job: ActiveJob,
): Promise<void> {
  const { uid, name, messages, appstate, useE2EE, freshSessionPerMessage, delayMs, loop, maxMessages } = cfg;

  emitLog(userId, '🔑 Logging in to Facebook...');

  let api: any = null;
  let fbClient: any = null;
  let FBClient: any = null;

  try {
    const pkg = 'fca-pika-bot';
    const imported = (await import(pkg)) as any;
    FBClient = imported.FBClient;
    const { fcaInstance, fmeInstance } = imported;

    const { login, fcaLogger } = fcaInstance({ emitLogger: true });
    fcaLogger.on('info', (l: { message: string }) =>
      emitLog(userId, `[fca] ${l.message}`),
    );
    fcaLogger.on('warn', (l: { message: string }) =>
      emitLog(userId, `[fca] ⚠️ ${l.message}`),
    );
    fcaLogger.on('error', (l: { message: string }) =>
      emitLog(userId, `[fca] ❌ ${l.message}`),
    );

    // Set up FME logger ONCE per job (not inside connectE2EE) so the global
    // FME log emitter is not reset on every E2EE reconnect attempt. Resetting
    // it inside connectE2EE would orphan previous listeners and, with multiple
    // concurrent jobs, would route another user's FME logs to this job's room.
    const { fmeLogger } = (fmeInstance as (opts: { emitLogger: boolean }) => { fmeLogger: any })({ emitLogger: true });
    fmeLogger.on('info', (l: { message: string }) =>
      emitLog(userId, `[fme] ${l.message}`),
    );
    fmeLogger.on('warn', (l: { message: string }) =>
      emitLog(userId, `[fme] ⚠️ ${l.message}`),
    );
    fmeLogger.on('error', (l: { message: string }) =>
      emitLog(userId, `[fme] ❌ ${l.message}`),
    );

    api = await new Promise<any>((resolve, reject) => {
      login({ appState: appstate }, (err: any, resolvedApi: any) => {
        if (err) return reject(err);
        resolvedApi.setOptions({
          listenEvents: false,
          selfListen: false,
          logLevel: 'silent',
        });
        resolve(resolvedApi);
      });
    });

    emitLog(userId, '✅ Logged in!');

    /** Establishes (or re-establishes) the E2EE connection and returns the client. */
    async function connectE2EE(): Promise<any> {
      // FME logger is already set up once per job outside this function.
      // We only create a fresh FBClient here — do NOT call fmeInstance() again
      // or the global FME emitter will reset and previous listeners will be orphaned.
      const client = new FBClient({ platform: 'messenger', api });
      const { userId: fbUserId } = await client.connect();
      await client.connectE2EE({ userId: fbUserId, onUpdateDevice: () => {} });
      return client;
    }

    if (useE2EE) {
      emitLog(userId, '🔒 Setting up E2EE connection...');
      try {
        fbClient = await connectE2EE();
        emitLog(userId, '✅ E2EE connection established!');
      } catch (e2eeErr: any) {
        emitLog(
          userId,
          `⚠️ E2EE setup failed: ${e2eeErr?.message ?? String(e2eeErr)}`,
        );
        emitLog(userId, '📨 Falling back to plain MQTT mode...');
        fbClient = null;
      }
    }

    emitLog(userId, `\n🚀 Starting message loop → UID: ${uid} | Name: ${name}`);
    emitLog(
      userId,
      `   Mode: ${fbClient ? '🔒 E2EE' : '📨 Plain MQTT'} | Delay: ${delayMs}ms | Loop: ${loop ? 'yes' : 'no'} | Max: ${maxMessages === 0 ? '∞' : maxMessages}`,
    );

    let msgIndex = 0;
    let consecutiveFailures = 0;

    while (!job.stopped) {
      if (maxMessages > 0 && job.sentCount >= maxMessages) {
        emitLog(userId, `✅ Reached max messages (${maxMessages}). Done!`);
        break;
      }

      const rawMsg = messages[msgIndex]!;
      const hasPlaceholder = /\{name\}/i.test(rawMsg);
      const message = hasPlaceholder
        ? rawMsg.replace(/\{name\}/gi, name)
        : name
          ? `${name} ${rawMsg}`
          : rawMsg;

      try {
        if (fbClient) {
          // Wrap with a timeout — if the E2EE socket drops, internal calls like
          // getDeviceList await a frame that never arrives. Without a timeout the
          // whole loop freezes silently after just a couple of messages.
          await withTimeout(
            fbClient.sendMessage({ threadId: uid, text: message }),
            E2EE_SEND_TIMEOUT_MS,
            'E2EE sendMessage',
          );

          // ── Fresh-session mode ────────────────────────────────────────────
          // Facebook's E2EE server only delivers PreKeySignalMessages ("pkmsg"
          // — session-initiation frames) to new/unaccepted conversations. Once
          // a Signal session is established the library sends ratcheted
          // WhisperMessages ("msg") which Facebook silently holds until the
          // recipient accepts the conversation. To ensure every message is
          // delivered we clear the recipient's Signal sessions after each send
          // so the next message re-establishes a new session and goes out as
          // "pkmsg". This consumes one one-time prekey per device per message
          // but guarantees delivery regardless of conversation-acceptance state.
          if (freshSessionPerMessage) {
            const cleared = clearRecipientSessions(fbClient, uid);
            if (cleared > 0) {
              emitLog(userId, `[E2EE] ♻️  Cleared ${cleared} session(s) for next pkmsg send`);
            } else if (job.sentCount > 0) {
              // Warn if no sessions found after a successful prior send — this suggests
              // the DeviceStore sessions Map is not accessible or uses an unexpected key
              // format. The next send will likely re-use an existing session and go as
              // "msg" rather than "pkmsg", risking silent non-delivery.
              emitLog(userId, `[E2EE] ⚠️  No sessions found to clear — next send may not be pkmsg`);
            }
          }
        } else {
          await new Promise<void>((resolve, reject) => {
            api.sendMessage(message, uid, (err: any) => {
              if (err) return reject(err);
              resolve();
            });
          });
        }
        consecutiveFailures = 0;
        job.sentCount++;
        emitLog(
          userId,
          `${fbClient ? '[E2EE]' : '[MQTT]'} [${job.sentCount}] → "${message.length > 60 ? message.substring(0, 60) + '…' : message}"`,
        );
        emitStatus(userId, true, job.sentCount);
      } catch (sendErr: any) {
        consecutiveFailures++;
        emitLog(userId, `❌ Send failed: ${sendErr?.message ?? String(sendErr)}`);

        // After several consecutive failures the E2EE socket has likely dropped.
        // Attempt a reconnect so the loop can keep going instead of sending into
        // a dead connection (or hanging on every subsequent call).
        if (fbClient && consecutiveFailures >= E2EE_RECONNECT_AFTER_FAILURES) {
          emitLog(userId, `🔄 ${consecutiveFailures} consecutive failures — reconnecting E2EE...`);
          try {
            await fbClient.disconnect().catch(() => {});
          } catch { /* ignore */ }
          fbClient = null;
          try {
            fbClient = await withTimeout(connectE2EE(), 30_000, 'E2EE reconnect');
            consecutiveFailures = 0;
            emitLog(userId, '✅ E2EE reconnected — resuming loop');
          } catch (reconnErr: any) {
            emitLog(userId, `⚠️ Reconnect failed: ${reconnErr?.message ?? String(reconnErr)} — continuing in MQTT mode`);
            fbClient = null;
          }
        }
      }

      msgIndex++;
      if (msgIndex >= messages.length) {
        if (!loop) {
          emitLog(userId, '\n✅ All messages sent. Done!');
          break;
        }
        msgIndex = 0;
        emitLog(userId, '🔄 Looping back to first message...');
      }

      if (!job.stopped) {
        await new Promise<void>((r) => setTimeout(r, delayMs));
      }
    }
  } catch (fatalErr: any) {
    emitLog(userId, `❌ Fatal error: ${fatalErr?.message ?? String(fatalErr)}`);
  } finally {
    if (fbClient) {
      try {
        await fbClient.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
    // Only emit done from here if the job wasn't already stopped by the
    // stop handler (which emits done immediately to update the UI promptly).
    if (activeJobs.has(userId)) {
      activeJobs.delete(userId);
      emitLog(userId, `\n🏁 Session ended. Total sent: ${job.sentCount}`);
      emitDone(userId, job.sentCount);
    } else {
      // Job was already removed by the stop handler; just log session end.
      emitLog(userId, `\n🏁 Session ended. Total sent: ${job.sentCount}`);
    }
  }
}

// ── Controller ────────────────────────────────────────────────────────────────

export class E2EEConvoController {
  async start(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    if (activeJobs.has(userId)) {
      res
        .status(409)
        .json({ error: 'A job is already running. Stop it first.' });
      return;
    }

    const dto = req.body as E2EEConvoStartDto;

    if (
      typeof dto.uid !== 'string' ||
      !dto.uid.trim() ||
      !Array.isArray(dto.messages) ||
      dto.messages.length === 0 ||
      !Array.isArray(dto.appstate) ||
      dto.appstate.length === 0
    ) {
      res.status(400).json({
        error: 'Missing required fields: uid, name, messages, appstate',
      });
      return;
    }

    const job: ActiveJob = { stopped: false, sentCount: 0 };
    activeJobs.set(userId, job);

    void runLoop(userId, dto, job);

    res.status(200).json({ ok: true });
  }

  async stop(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const job = activeJobs.get(userId);
    if (!job) {
      res.status(404).json({ error: 'No active job found.' });
      return;
    }

    job.stopped = true;
    activeJobs.delete(userId);

    emitLog(userId, `\n🛑 Stopped by user. Total sent: ${job.sentCount}`);
    emitDone(userId, job.sentCount);

    res.status(200).json({ ok: true, sentCount: job.sentCount });
  }

  async status(req: Request, res: Response): Promise<void> {
    const userId = await requireSession(req, res);
    if (!userId) return;

    const job = activeJobs.get(userId);
    res.status(200).json({
      running: !!job,
      sentCount: job?.sentCount ?? 0,
    });
  }
}

export const e2eeConvoController = new E2EEConvoController();
