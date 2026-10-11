import { describe, expect, it } from 'vitest';
import {
  getWhatsAppPhoneDigits,
  isAuthorizedWhatsAppOwnerMessage,
  maskWhatsAppPhone,
  parseWhatsAppOwnerCommand,
} from '@/engine/adapters/platform/whatsapp/owner-control.lib.js';

describe('WhatsApp owner control helpers', () => {
  it('normalizes phone JIDs and device-qualified JIDs', () => {
    expect(getWhatsAppPhoneDigits('+919876543210')).toBe('919876543210');
    expect(getWhatsAppPhoneDigits('919876543210:4@s.whatsapp.net')).toBe('919876543210');
  });

  it('only recognizes exact START and STOP commands', () => {
    expect(parseWhatsAppOwnerCommand(' Stop ')).toBe('stop');
    expect(parseWhatsAppOwnerCommand('START')).toBe('start');
    expect(parseWhatsAppOwnerCommand('please stop')).toBeNull();
    expect(parseWhatsAppOwnerCommand('restart')).toBeNull();
  });

  it('authorizes only the configured owner in a direct chat', () => {
    expect(
      isAuthorizedWhatsAppOwnerMessage(
        '+919876543210',
        '919876543210:2@s.whatsapp.net',
        '919876543210@s.whatsapp.net',
        false,
      ),
    ).toBe(true);
    expect(
      isAuthorizedWhatsAppOwnerMessage(
        '+919876543210',
        '919876543210@s.whatsapp.net',
        '120363000000000000@g.us',
        true,
      ),
    ).toBe(false);
    expect(
      isAuthorizedWhatsAppOwnerMessage(
        '+919876543210',
        '919876543211@s.whatsapp.net',
        '919876543211@s.whatsapp.net',
        false,
      ),
    ).toBe(false);
  });

  it('masks the configured phone for the UI', () => {
    expect(maskWhatsAppPhone('919876543210')).toBe('+91••••••3210');
  });
});
