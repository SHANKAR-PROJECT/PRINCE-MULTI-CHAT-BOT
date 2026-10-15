import { describe, expect, it } from 'vitest';
import {
  getWhatsAppBackoffDelay,
  shouldRecycleStuckWhatsAppSocket,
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

  it('only closes a transport that is still connecting', () => {
    expect(shouldRecycleStuckWhatsAppSocket(true)).toBe(true);
    expect(shouldRecycleStuckWhatsAppSocket(false)).toBe(false);
  });
});
