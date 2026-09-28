import { describe, expect, it, vi } from 'vitest';
import {
  ensureWhatsAppLoginAttempt,
  getWhatsAppAttempt,
  publicWhatsAppAttempt,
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
});