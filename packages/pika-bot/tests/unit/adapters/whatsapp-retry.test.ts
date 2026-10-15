import { describe, expect, it } from 'vitest';
import {
  getWhatsAppBackoffDelay,
  shouldRecycleTimedOutWhatsAppSocket,
} from '../../../src/engine/adapters/platform/whatsapp/retry.lib.js';

describe('WhatsApp reconnect backoff', () => {
  it('doubles retry intervals and caps them at the configured maximum', () => {
    expect(getWhatsAppBackoffDelay(1, 3_000, 120_000)).toBe(3_000);
    expect(getWhatsAppBackoffDelay(2, 3_000, 120_000)).toBe(6_000);
    expect(getWhatsAppBackoffDelay(3, 3_000, 120_000)).toBe(12_000);
    expect(getWhatsAppBackoffDelay(20, 3_000, 120_000)).toBe(120_000);
  });

  it('sanitizes invalid attempts and intervals', () => {
    expect(getWhatsAppBackoffDelay(0, 0, 0)).toBe(1);
  });

  it('recycles an open transport when the WhatsApp handshake is still not open', () => {
    expect(shouldRecycleTimedOutWhatsAppSocket(false, true)).toBe(true);
    expect(shouldRecycleTimedOutWhatsAppSocket(true, false)).toBe(true);
    expect(shouldRecycleTimedOutWhatsAppSocket(false, false)).toBe(false);
  });
});
