import { afterEach, describe, expect, it } from 'vitest';
import { Platforms } from '@/engine/modules/platform/platform.constants.js';
import {
  addWar,
  getWarEntry,
  removeWar,
  warState,
} from '@/app/lib/war-state.lib.js';

describe('war state platform identity matching', () => {
  afterEach(() => {
    warState.clear();
  });

  it('matches a WhatsApp bare target number with its incoming JID', () => {
    addWar('session-1', '919537508329', '', Platforms.WhatsApp);

    expect(
      getWarEntry('session-1', '919537508329:7@s.whatsapp.net', Platforms.WhatsApp),
    ).toEqual({ lang: '' });
    expect(
      removeWar('session-1', '919537508329@s.whatsapp.net', Platforms.WhatsApp),
    ).toBe(true);
  });
});