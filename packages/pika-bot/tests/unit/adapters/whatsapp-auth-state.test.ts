import { describe, expect, it, vi } from 'vitest';
vi.mock('@/engine/adapters/platform/whatsapp/mongo-auth-state.lib.js', () => ({
  deleteMongoWhatsAppAuthState: vi.fn(),
}));
import {
  ensureWhatsAppLoginAttempt,
  getWhatsAppAttempt,
  publicWhatsAppAttempt,
  registerWhatsAppSocket,
  requestWhatsAppPairingCode,
  unregisterWhatsAppSocket,
  WhatsAppPairingRequestTimeoutError,
} from '@/engine/adapters/platform/whatsapp/auth-state.lib.js';

describe('WhatsApp transient login attempts', () => {
  it('scopes attempts to the authenticated owner and opaque attempt id', () => {
    const attempt = ensureWhatsAppLoginAttempt('owner-a', 'session-a');
    expect(getWhatsAppAttempt('owner-a', 'session-a', attempt.id)?.id).toBe(attempt.id);
    expect(getWhatsAppAttempt('owner-b', 'session-a', attempt.id)).toBeNull();
    expect(publicWhatsAppAttempt(attempt)).not.toHaveProperty('requestPairingCode');
  });

  it('expires attempts after the five minute TTL', () => {
    vi.useFakeTimers();
    const attempt = ensureWhatsAppLoginAttempt('ttl-owner', 'ttl-session');
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(getWhatsAppAttempt('ttl-owner', 'ttl-session', attempt.id)).toBeNull();
    vi.useRealTimers();
  });

  it('does not call a socket after it has been unregistered', async () => {
    const handler = vi.fn(async () => 'unused');
    const attempt = ensureWhatsAppLoginAttempt('closed-owner', 'closed-session');
    registerWhatsAppSocket('closed-owner', 'closed-session', handler);
    unregisterWhatsAppSocket('closed-owner', 'closed-session', handler);

    await expect(
      requestWhatsAppPairingCode('closed-owner', 'closed-session', attempt.id, '+15551234567'),
    ).rejects.toThrow('WhatsApp session is not ready for pairing code');
    expect(handler).not.toHaveBeenCalled();
  });

  it('times out when WhatsApp does not return a pairing code', async () => {
    vi.useFakeTimers();
    const handler = vi.fn(() => new Promise<string>(() => {}));
    const attempt = ensureWhatsAppLoginAttempt('timeout-owner', 'timeout-session');
    registerWhatsAppSocket('timeout-owner', 'timeout-session', handler);

    const request = requestWhatsAppPairingCode(
      'timeout-owner',
      'timeout-session',
      attempt.id,
      '+15551234567',
    );
    const assertion = expect(request).rejects.toBeInstanceOf(WhatsAppPairingRequestTimeoutError);
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    vi.useRealTimers();
  });
});