/**
 * fca-pika-bot — Unified Facebook Chat API for Node.js
 *
 * Developer  : Prince Malhotra (@DEVLOPER-PRINCE)
 * Package    : fca-pika-bot
 * Description: The most powerful & advanced FCA library.
 *              Write once — run everywhere on Facebook Messenger.
 *
 * Aggregates the full public surface of both bundled libraries so consumers
 * never need to know the internal structure. Everything is imported from
 * "fca-pika-bot".
 *
 * Bundled libraries:
 *   ./lib/FB-Messenger-E2EE  — E2EE Noise/Signal transport (TypeScript/ESM)
 *   ./lib/fca-unofficial     — FCA login + plaintext Messenger API (CommonJS)
 */

// ─── Banner ──────────────────────────────────────────────────────────────────
// Runs on first import — idempotent (prints only once per process).
import './banner.js';

// ─── E2EE library (FB-Messenger-E2EE) ────────────────────────────────────────
export { FBClient } from '../lib/FB-Messenger-E2EE/dist/index.js';
export { E2EEService } from '../lib/FB-Messenger-E2EE/dist/index.js';
export { fmeInstance } from '../lib/FB-Messenger-E2EE/dist/index.js';

export type {
  ClientOptions,
  SessionData,
  MessengerEventMap,
  ConnectE2EEOptions,
} from '../lib/FB-Messenger-E2EE/dist/index.js';

export type {
  AuthConfig,
  AppEnv,
} from '../lib/FB-Messenger-E2EE/dist/index.js';

export type {
  Attachment,
  Mention,
  ReplyTo,
  Platform,
  MessengerEvent,
  E2EEMessage,
  E2EEMessageKind,
} from '../lib/FB-Messenger-E2EE/dist/index.js';

export type {
  SendMessageInput,
  SendMediaInput,
  SendReactionInput,
  TypingInput,
} from '../lib/FB-Messenger-E2EE/dist/index.js';

export type {
  E2EESendTextOptions,
  E2EESendTextResult,
  E2EEEncryptMediaOptions,
  E2EEEncryptMediaResult,
  E2EEDecryptMediaOptions,
  E2EEDownloadOptions,
  E2EEDownloadResult,
} from '../lib/FB-Messenger-E2EE/dist/index.js';

export type {
  MediaUploadConfig,
  MediaUploadResult,
  MmsTypeStr,
} from '../lib/FB-Messenger-E2EE/dist/index.js';

// ─── FCA login (fca-unofficial) ───────────────────────────────────────────────
import fcaLogin from '../lib/fca-unofficial/index.js';
import type EventEmitter from 'node:events';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FcaLoginFn = (loginData: any, options?: any, callback?: any) => any;

/**
 * FCA login — authenticates with Facebook using appState or email/password.
 * Returns a Promise<api> when no callback is provided.
 *
 * @example
 *   import { login } from 'fca-pika-bot';
 *   const api = await login({ appState });
 */
export const login: FcaLoginFn = fcaLogin as FcaLoginFn;

/**
 * Factory for consumer-controlled FCA log routing.
 * When emitLogger is true, all internal log output is routed through
 * the returned fcaLogger EventEmitter instead of being written to stderr.
 *
 * @example
 *   import { fcaInstance } from 'fca-pika-bot';
 *   const { login, fcaLogger } = fcaInstance({ emitLogger: true });
 *   fcaLogger.on('warn', ({ message }) => myLogger.warn(message));
 */
export const fcaInstance: (opts?: { emitLogger?: boolean }) => {
  login: FcaLoginFn;
  fcaLogger: EventEmitter;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} = (fcaLogin as any).fcaInstance;

/**
 * Default export — drop-in replacement for the classic
 * `require("fca-unofficial")` / `require("fca-cat-bot")` pattern.
 *
 * @example
 *   import login from 'fca-pika-bot';
 *   const api = await login({ appState });
 */
export default fcaLogin;
