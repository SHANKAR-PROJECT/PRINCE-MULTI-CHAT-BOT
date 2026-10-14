import { describe, expect, it } from 'vitest';
import { normalizeWhatsAppConvoConfig } from '../../../src/engine/adapters/platform/whatsapp/convo-config.lib.js';

describe('WhatsApp Convo configuration', () => {
  it('trims and normalizes fields while preserving one message per line', () => {
    expect(normalizeWhatsAppConvoConfig({
      targetId: ' 919876543210 ',
      namePrefix: ' Satish ',
      messages: [' first line ', '', 'second line'],
      delaySeconds: 0,
      loop: false,
      maxMessages: -4,
    })).toEqual({
      targetId: '919876543210',
      namePrefix: 'Satish',
      messages: ['first line', 'second line'],
      delaySeconds: 1,
      loop: false,
      maxMessages: 0,
    });
  });

  it('rejects configurations without a target or messages', () => {
    expect(() => normalizeWhatsAppConvoConfig({
      targetId: '',
      messages: ['one'],
    })).toThrow('Choose a WhatsApp target');

    expect(() => normalizeWhatsAppConvoConfig({
      targetId: '919876543210',
      messages: [' ', ''],
    })).toThrow('Add at least one Convo message');
  });
});
