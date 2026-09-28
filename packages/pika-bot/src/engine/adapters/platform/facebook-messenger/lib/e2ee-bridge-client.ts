/**
 * TypeScript RPC client for the fbchat-bridge-e2ee Go binary.
 *
 * The Go binary wraps mautrix/meta + whatsmeow to handle Facebook Messenger
 * E2EE (Labyrinth / Signal protocol) for BOTH 1:1 DM threads AND group threads.
 * It communicates via stdin/stdout line-delimited JSON:
 *
 *   Request  → {"id": N, "method": "...", "params": {...}}\n
 *   Response ← {"id": N, "ok": true, "data": {...}}\n
 *   Event    ← {"event": {"type": "...", "data": {...}, "timestamp": N}}\n
 *
 * WHY this replaces @johnlester-0369/fb-messenger-e2ee (FBClient):
 *   FBClient's JavaScript Signal impl throws SenderKeyDistributionMessage
 *   errors on group E2EE and triggers a full disconnect+reconnect loop.
 *   mautrix/meta is the gold-standard Go implementation used by Beeper and
 *   other production bridges — it handles DM + Group E2EE without errors.
 */

import { spawn, type ChildProcess } from 'child_process';
import { createInterface } from 'readline';
import { EventEmitter } from 'events';
import path from 'path';
import { fileURLToPath } from 'url';
import { isCookieString, cookiesToAppstate } from './cookiesToAppstate.js';

// ── Path resolution ─────────────────────────────────────────────────────────

// File is at: packages/pika-bot/src/engine/adapters/platform/facebook-messenger/lib/
// Binary at:  packages/pika-bot/build/fbchat-bridge-e2ee
// 6 levels up: lib → fm → platform → adapters → engine → src → packages/pika-bot

const _dir = path.dirname(fileURLToPath(import.meta.url));
export const BRIDGE_BINARY_PATH = path.resolve(
  _dir, '..', '..', '..', '..', '..', '..', 'build', 'fbchat-bridge-e2ee',
);

// ── Types ───────────────────────────────────────────────────────────────────

interface RpcResponse {
  id: number;
  ok: boolean;
  data?: Record<string, unknown>;
  error?: string;
}

export interface BridgeEvent {
  type: string;
  data: Record<string, unknown>;
  timestamp: number;
}

export interface BridgeE2EEMessage {
  id: string;
  threadId: number;
  chatJid: string;
  senderJid: string;
  senderId: number;
  text: string;
  timestampMs: number;
  attachments?: Array<{ type: string; url?: string; fileName?: string }>;
  replyTo?: { messageId: string; senderId?: number; text?: string };
}

export interface BridgeE2EEReaction {
  messageId: string;
  threadId: number;
  chatJid: string;
  senderJid: string;
  actorId: number;
  reaction: string;
  timestampMs: number;
}

// ── E2EEBridgeClient ────────────────────────────────────────────────────────

export class E2EEBridgeClient extends EventEmitter {
  #proc: ChildProcess | null = null;
  #nextId = 1;
  #pending = new Map<
    number,
    {
      resolve: (v: Record<string, unknown>) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  #closed = true;

  get isRunning(): boolean {
    return this.#proc !== null && !this.#closed;
  }

  /**
   * Spawn the bridge binary, connect to Facebook (LightSpeed socket), then
   * register E2EE (Noise Protocol / Labyrinth).
   *
   * @param cookies     Flat cookie map: {c_user, xs, datr, fr, ...}
   * @param devicePath  Optional file path for persistent E2EE device state.
   *                    When provided the bridge saves/loads Signal keys from this
   *                    file so it reconnects as the SAME device on every restart —
   *                    no re-registration, existing encrypted sessions stay valid.
   *                    Falls back to in-memory-only mode when omitted.
   * @returns The Facebook user ID reported by the bridge after login.
   */
  async connect(
    cookies: Record<string, string>,
    devicePath?: string,
    deviceData?: string,
    deviceDataMode = false,
  ): Promise<{ userId: string }> {
    if (this.#proc !== null) throw new Error('Bridge already running — call stop() first');

    this.#proc = spawn(BRIDGE_BINARY_PATH, [], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.#closed = false;

    const rl = createInterface({ input: this.#proc.stdout! });
    rl.on('line', (line) => this.#handleLine(line));

    this.#proc.stderr!.on('data', (chunk: Buffer) => {
      process.stderr.write(`[e2ee-bridge] ${chunk.toString()}`);
    });

    // Catch spawn-level errors (e.g. ENOENT when binary is missing) — without this
    // listener Node.js emits an unhandled 'error' event that crashes the process.
    this.#proc.on('error', (spawnErr) => {
      this.#closed = true;
      for (const { reject, timer } of this.#pending.values()) {
        clearTimeout(timer);
        reject(spawnErr);
      }
      this.#pending.clear();
      this.#proc = null;
      this.emit('bridge_spawn_error', spawnErr);
    });

    this.#proc.on('exit', (code) => {
      this.#closed = true;
      const err = new Error(`Bridge exited (code=${code ?? 'null'})`);
      for (const { reject, timer } of this.#pending.values()) {
        clearTimeout(timer);
        reject(err);
      }
      this.#pending.clear();
      this.#proc = null;
      this.emit('bridge_closed', { code });
    });

    // Initialize client.
    // Device persistence strategy:
    //   - devicePath provided → bridge reads/writes Signal device state to that file.
    //     On every restart the bridge reconnects as the SAME registered device so
    //     existing E2EE sessions remain valid (no re-registration, no key loss).
    //   - devicePath absent → e2eeMemoryOnly: true — fresh keys each run.
    //     This means re-registration on every restart and existing sessions break
    //     until the sender's client fetches the new device's pre-keys. Avoid in prod.
    await this.#rpc('newClient', {
      cookies,
      platform: 'facebook',
      logLevel: 'debug',
       ...(deviceData ? { deviceData } : deviceDataMode ? { deviceDataMode: true } : devicePath ? { devicePath } : { e2eeMemoryOnly: true }),
    });

    // Connect LightSpeed socket (HTTP auth phase — xs cookie must be valid)
    let info: Record<string, unknown>;
    try {
      info = await this.#rpc('connect', {}, 120_000);
    } catch (err) {
      throw new Error(`[LightSpeed-Connect] ${err instanceof Error ? err.message : String(err)}`);
    }
    const user = (info.user as Record<string, unknown>) ?? {};
    const userId = String(user.id ?? '');

    // Connect E2EE (Noise Protocol / Signal Sender Keys)
    try {
      await this.#rpc('connectE2EE', {}, 60_000);
    } catch (err) {
      throw new Error(`[E2EE-Registration] ${err instanceof Error ? err.message : String(err)}`);
    }

    return { userId };
  }

  /**
   * Send an E2EE text message.
   * chatJid format: "<userId>@msgr" for DMs, "<groupId>@g.us" for groups.
   */
  async sendE2EEMessage(params: {
    chatJid: string;
    text: string;
    replyToId?: string;
    replyToSenderJid?: string;
  }): Promise<{ messageId: string; timestampMs: number }> {
    const res = await this.#rpc(
      'sendE2EEMessage',
      {
        chatJid: params.chatJid,
        text: params.text,
        replyToId: params.replyToId ?? '',
        replyToSenderJid: params.replyToSenderJid ?? '',
      },
      30_000,
    );
    return {
      messageId: String(res.messageId ?? ''),
      timestampMs: Number(res.timestampMs ?? 0),
    };
  }

  /** Send an E2EE reaction. */
  async sendE2EEReaction(
    chatJid: string,
    messageId: string,
    senderJid: string,
    emoji: string,
  ): Promise<void> {
    await this.#rpc('sendE2EEReaction', { chatJid, messageId, senderJid, emoji }, 15_000);
  }

  /**
   * Send an E2EE image.
   * data is sent as base64 (Go []byte JSON encoding).
   * chatJid format: "<userId>@msgr" for DMs, "<groupId>@g.us" for groups.
   */
  async sendE2EEImage(params: {
    chatJid: string;
    data: Buffer;
    mimeType?: string;
    caption?: string;
    width?: number;
    height?: number;
    replyToId?: string;
    replyToSenderJid?: string;
  }): Promise<{ messageId: string; timestampMs: number }> {
    const res = await this.#rpc(
      'sendE2EEImage',
      {
        chatJid: params.chatJid,
        data: params.data.toString('base64'),
        mimeType: params.mimeType ?? 'image/jpeg',
        caption: params.caption ?? '',
        width: params.width ?? 0,
        height: params.height ?? 0,
        replyToId: params.replyToId ?? '',
        replyToSenderJid: params.replyToSenderJid ?? '',
      },
      60_000,
    );
    return {
      messageId: String(res.messageId ?? ''),
      timestampMs: Number(res.timestampMs ?? 0),
    };
  }

  /**
   * Send an E2EE video.
   */
  async sendE2EEVideo(params: {
    chatJid: string;
    data: Buffer;
    mimeType?: string;
    caption?: string;
    width?: number;
    height?: number;
    duration?: number;
    replyToId?: string;
    replyToSenderJid?: string;
  }): Promise<{ messageId: string; timestampMs: number }> {
    const res = await this.#rpc(
      'sendE2EEVideo',
      {
        chatJid: params.chatJid,
        data: params.data.toString('base64'),
        mimeType: params.mimeType ?? 'video/mp4',
        caption: params.caption ?? '',
        width: params.width ?? 0,
        height: params.height ?? 0,
        duration: params.duration ?? 0,
        replyToId: params.replyToId ?? '',
        replyToSenderJid: params.replyToSenderJid ?? '',
      },
      120_000,
    );
    return {
      messageId: String(res.messageId ?? ''),
      timestampMs: Number(res.timestampMs ?? 0),
    };
  }

  /**
   * Send an E2EE audio / voice message.
   * Set ptt=true to show as a voice clip in Messenger.
   */
  async sendE2EEAudio(params: {
    chatJid: string;
    data: Buffer;
    mimeType?: string;
    duration?: number;
    ptt?: boolean;
    replyToId?: string;
    replyToSenderJid?: string;
  }): Promise<{ messageId: string; timestampMs: number }> {
    const res = await this.#rpc(
      'sendE2EEAudio',
      {
        chatJid: params.chatJid,
        data: params.data.toString('base64'),
        mimeType: params.mimeType ?? 'audio/mpeg',
        duration: params.duration ?? 0,
        ptt: params.ptt ?? false,
        replyToId: params.replyToId ?? '',
        replyToSenderJid: params.replyToSenderJid ?? '',
      },
      60_000,
    );
    return {
      messageId: String(res.messageId ?? ''),
      timestampMs: Number(res.timestampMs ?? 0),
    };
  }

  /**
   * Send an E2EE document / file.
   */
  async sendE2EEDocument(params: {
    chatJid: string;
    data: Buffer;
    filename: string;
    mimeType?: string;
    replyToId?: string;
    replyToSenderJid?: string;
  }): Promise<{ messageId: string; timestampMs: number }> {
    const res = await this.#rpc(
      'sendE2EEDocument',
      {
        chatJid: params.chatJid,
        data: params.data.toString('base64'),
        filename: params.filename,
        mimeType: params.mimeType ?? 'application/octet-stream',
        replyToId: params.replyToId ?? '',
        replyToSenderJid: params.replyToSenderJid ?? '',
      },
      60_000,
    );
    return {
      messageId: String(res.messageId ?? ''),
      timestampMs: Number(res.timestampMs ?? 0),
    };
  }

  /** Gracefully stop the bridge binary. */
  stop(): void {
    if (this.#proc) {
      // Best-effort disconnect RPC — ignore timeout/errors on teardown
      this.#rpc('disconnect', {}, 3_000).catch(() => {});
      setTimeout(() => {
        if (this.#proc) {
          this.#proc.kill('SIGTERM');
          this.#proc = null;
        }
      }, 500);
    }
    this.#closed = true;
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(new Error('Bridge stopped'));
    }
    this.#pending.clear();
  }

  // ── Private ───────────────────────────────────────────────────────────────

  #handleLine(line: string): void {
    let msg: RpcResponse & { event?: BridgeEvent };
    try {
      msg = JSON.parse(line);
    } catch {
      return; // ignore malformed lines
    }

    if (msg.event) {
      this.emit('bridge_event', msg.event as BridgeEvent);
      return;
    }

    const entry = this.#pending.get(msg.id);
    if (entry) {
      this.#pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.ok) {
        entry.resolve(msg.data ?? {});
      } else {
        entry.reject(new Error(msg.error ?? 'Unknown bridge error'));
      }
    }
  }

  async #rpc(
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 60_000,
  ): Promise<Record<string, unknown>> {
    if (!this.#proc || this.#closed) throw new Error('Bridge is not running');

    const id = this.#nextId++;
    const payload = JSON.stringify({ id, method, params }) + '\n';

    return new Promise<Record<string, unknown>>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`Bridge RPC "${method}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.#pending.set(id, { resolve, reject, timer });

      this.#proc!.stdin!.write(payload, (err) => {
        if (err) {
          this.#pending.delete(id);
          clearTimeout(timer);
          reject(new Error(`Bridge stdin write failed: ${err.message}`));
        }
      });
    });
  }
}

// ── Cookie extraction helper ─────────────────────────────────────────────────

const NEEDED_COOKIES = new Set(['c_user', 'xs', 'datr', 'fr', 'sb', 'wd']);

/**
 * Convert fca-unofficial appstate (JSON array of {key,value,...}) to the
 * flat cookie dict that the Go bridge expects.
 */
export function cookiesFromAppstate(appstateJson: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    // Handle raw cookie string format (e.g. "c_user=xxx; xs=yyy; datr=zzz")
    // cookiesToAppstate() converts it to the same [{key,value}] array fca uses,
    // so the bridge gets the same cookies as the MQTT session — fixing E2EE
    // when the session was added via cookie string instead of full FCA appstate.
    const arr: Array<{ key: string; value: string }> = isCookieString(appstateJson)
      ? cookiesToAppstate(appstateJson)
      : JSON.parse(appstateJson) as Array<{ key: string; value: string }>;
    for (const { key, value } of arr) {
      if (NEEDED_COOKIES.has(key)) out[key] = value;
    }
  } catch {
    /* ignore malformed appstate */
  }
  return out;
}

// ── MIME type helper ─────────────────────────────────────────────────────────

/**
 * Returns an appropriate MIME type string for a given filename, based on extension.
 * Falls back to application/octet-stream for unknown types.
 */
function getMimeTypeFromFilename(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
    gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp',
    mp4: 'video/mp4', mov: 'video/quicktime', avi: 'video/x-msvideo',
    webm: 'video/webm', mkv: 'video/x-matroska', '3gp': 'video/3gpp',
    mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav',
    m4a: 'audio/mp4', aac: 'audio/aac', opus: 'audio/opus', flac: 'audio/flac',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * Create a thin adapter object that looks like an FBClient but delegates
 * all sends to the Go bridge using chatJid-based E2EE.
 *
 * This lets E2EEApiProxy keep using its existing fbClient interface while
 * the actual encryption is handled by the bridge binary.
 *
 * Media params received from e2eeSendMedia in e2ee.ts:
 *   { threadId, data: Buffer, fileName: string, caption?: string, replyToMessageId?: string }
 */
export function createBridgeAdapter(
  bridge: E2EEBridgeClient,
  chatJid: string,
  senderJid: string,
): Record<string, (...args: any[]) => Promise<any>> {
  return {
    sendMessage: async ({ text, replyToMessageId }: { text?: string; replyToMessageId?: string }) => {
      const res = await bridge.sendE2EEMessage({
        chatJid,
        text: text ?? '',
        replyToId: replyToMessageId ?? '',
        replyToSenderJid: senderJid,
      });
      return { messageId: res.messageId };
    },

    sendImage: async ({ data, fileName, caption, replyToMessageId }: {
      data?: Buffer; fileName?: string; caption?: string; replyToMessageId?: string;
    }) => {
      if (data && data.length > 0) {
        return bridge.sendE2EEImage({
          chatJid,
          data,
          mimeType: getMimeTypeFromFilename(fileName ?? 'image.jpg'),
          caption: caption ?? '',
          replyToId: replyToMessageId ?? '',
          replyToSenderJid: senderJid,
        });
      }
      if (caption) return bridge.sendE2EEMessage({ chatJid, text: caption });
      return { messageId: '' };
    },

    sendVideo: async ({ data, fileName, caption, replyToMessageId }: {
      data?: Buffer; fileName?: string; caption?: string; replyToMessageId?: string;
    }) => {
      if (data && data.length > 0) {
        return bridge.sendE2EEVideo({
          chatJid,
          data,
          mimeType: getMimeTypeFromFilename(fileName ?? 'video.mp4'),
          caption: caption ?? '',
          replyToId: replyToMessageId ?? '',
          replyToSenderJid: senderJid,
        });
      }
      if (caption) return bridge.sendE2EEMessage({ chatJid, text: caption });
      return { messageId: '' };
    },

    sendAudio: async ({ data, fileName, replyToMessageId }: {
      data?: Buffer; fileName?: string; replyToMessageId?: string;
    }) => {
      if (data && data.length > 0) {
        return bridge.sendE2EEAudio({
          chatJid,
          data,
          mimeType: getMimeTypeFromFilename(fileName ?? 'audio.mp3'),
          ptt: false,
          replyToId: replyToMessageId ?? '',
          replyToSenderJid: senderJid,
        });
      }
      return { messageId: '' };
    },

    sendFile: async ({ data, fileName, caption, replyToMessageId }: {
      data?: Buffer; fileName?: string; caption?: string; replyToMessageId?: string;
    }) => {
      if (data && data.length > 0) {
        return bridge.sendE2EEDocument({
          chatJid,
          data,
          filename: fileName ?? 'file',
          mimeType: getMimeTypeFromFilename(fileName ?? 'file'),
          replyToId: replyToMessageId ?? '',
          replyToSenderJid: senderJid,
        });
      }
      if (caption) return bridge.sendE2EEMessage({ chatJid, text: caption });
      return { messageId: '' };
    },

    sendReaction: async ({ messageId, reaction }: { messageId?: string; reaction?: string }) => {
      if (messageId && reaction !== undefined) {
        await bridge.sendE2EEReaction(chatJid, messageId, senderJid, reaction).catch(() => {});
      }
    },

    unsendMessage: async () => {
      /* E2EE unsend not supported by bridge */
    },
  };
}
