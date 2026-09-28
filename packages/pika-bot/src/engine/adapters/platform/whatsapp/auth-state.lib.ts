import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import QRCode from 'qrcode';
import { deleteMongoWhatsAppAuthState } from './mongo-auth-state.lib.js';

const TTL_MS = 5 * 60_000;

export type WhatsAppAuthStatus = 'waiting' | 'qr' | 'pairing' | 'linked' | 'logged-out' | 'error';
interface Attempt {
  id: string;
  userId: string;
  sessionId: string;
  status: WhatsAppAuthStatus;
  qr?: string;
  pairingCode?: string;
  error?: string;
  expiresAt: number;
  requestPairingCode?: (phone: string) => Promise<string>;
}

const attempts = new Map<string, Attempt>();
const bySession = new Map<string, string>();

function sessionKey(userId: string, sessionId: string): string {
  return `${userId}:whatsapp:${sessionId}`;
}
function prune(): void {
  const now = Date.now();
  for (const [id, attempt] of attempts) {
    if (attempt.expiresAt <= now) {
      attempts.delete(id);
      if (bySession.get(sessionKey(attempt.userId, attempt.sessionId)) === id) bySession.delete(sessionKey(attempt.userId, attempt.sessionId));
    }
  }
}
export function ensureWhatsAppLoginAttempt(userId: string, sessionId: string): Attempt {
  prune();
  const existing = bySession.get(sessionKey(userId, sessionId));
  if (existing && attempts.has(existing)) return attempts.get(existing)!;
  const attempt: Attempt = { id: randomUUID(), userId, sessionId, status: 'waiting', expiresAt: Date.now() + TTL_MS };
  attempts.set(attempt.id, attempt);
  bySession.set(sessionKey(userId, sessionId), attempt.id);
  return attempt;
}
export function updateWhatsAppAttempt(
  userId: string,
  sessionId: string,
  update: Partial<
    Pick<Attempt, 'status' | 'error' | 'requestPairingCode' | 'pairingCode'>
  > & { qr?: string },
): void {
  const attempt = ensureWhatsAppLoginAttempt(userId, sessionId);
  if (update.status === 'waiting' && !('error' in update)) delete attempt.error;
  if (update.qr) void QRCode.toDataURL(update.qr, { margin: 1 }).then((qr) => {
    attempt.qr = qr;
    attempt.status = 'qr';
  });
  Object.assign(attempt, update, { expiresAt: Date.now() + TTL_MS });
}
export function getWhatsAppAttempt(userId: string, sessionId: string, id: string): Attempt | null {
  prune();
  const attempt = attempts.get(id);
  return attempt && attempt.userId === userId && attempt.sessionId === sessionId ? attempt : null;
}
export async function requestWhatsAppPairingCode(userId: string, sessionId: string, id: string, phone: string): Promise<string> {
  const attempt = getWhatsAppAttempt(userId, sessionId, id);
  if (!attempt?.requestPairingCode) throw new Error('WhatsApp session is not ready for pairing code');
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Phone number must be in E.164 format');
  const code = await attempt.requestPairingCode(phone.replace(/\D/g, ''));
  attempt.pairingCode = code;
  attempt.status = 'pairing';
  attempt.expiresAt = Date.now() + TTL_MS;
  return code;
}
export function registerWhatsAppSocket(userId: string, sessionId: string, requestPairingCode: (phone: string) => Promise<string>): void {
  const attempt = ensureWhatsAppLoginAttempt(userId, sessionId);
  attempt.requestPairingCode = requestPairingCode;
}
export function clearWhatsAppAuthState(userId: string, sessionId: string): void {
  const id = bySession.get(sessionKey(userId, sessionId));
  if (id) attempts.delete(id);
  bySession.delete(sessionKey(userId, sessionId));
}
export async function deleteWhatsAppAuthDirectory(userId: string, sessionId: string): Promise<void> {
  if (process.env['DATABASE_TYPE'] === 'mongodb') {
    await deleteMongoWhatsAppAuthState(userId, sessionId);
    return;
  }
  await rm(join(process.env['WHATSAPP_AUTH_DIR'] ?? 'data/whatsapp-auth', userId, sessionId), { recursive: true, force: true });
}
export function publicWhatsAppAttempt(attempt: Attempt): {
  attemptId: string; status: WhatsAppAuthStatus; qr?: string; pairingCode?: string; error?: string; expiresAt: number;
} {
  return {
    attemptId: attempt.id,
    status: attempt.status,
    ...(attempt.qr ? { qr: attempt.qr } : {}),
    ...(attempt.pairingCode ? { pairingCode: attempt.pairingCode } : {}),
    ...(attempt.error ? { error: attempt.error } : {}),
    expiresAt: attempt.expiresAt,
  };
}