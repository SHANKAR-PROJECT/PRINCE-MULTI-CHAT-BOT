import { describe, expect, it } from 'vitest';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import {
  normalizePlatformUserId,
  platformUserIdsMatch,
} from '@/engine/utils/platform-user-id.util.js';

describe('normalizePlatformUserId', () => {
  it('matches WhatsApp bare numbers with standard and device-qualified JIDs', () => {
    expect(normalizePlatformUserId(Platforms.WhatsApp, '+91 95300-12345')).toBe(
      '919530012345',
    );
    expect(
      normalizePlatformUserId(
        Platforms.WhatsApp,
        '919530012345:7@s.whatsapp.net',
      ),
    ).toBe('919530012345');
  });

  it('preserves opaque WhatsApp LIDs', () => {
    expect(normalizePlatformUserId(Platforms.WhatsApp, '123456789@lid')).toBe(
      '123456789@lid',
    );
  });

  it('does not alter IDs for other platforms', () => {
    expect(normalizePlatformUserId(Platforms.Telegram, ' 12345 ')).toBe('12345');
    expect(normalizePlatformUserId(Platforms.Discord, 'user#1234')).toBe(
      'user#1234',
    );
  });

  it('matches a local WhatsApp number with its country-code form', () => {
    expect(
      platformUserIdsMatch(
        Platforms.WhatsApp,
        '7295938602',
        '917295938602@s.whatsapp.net',
      ),
    ).toBe(true);
  });
});