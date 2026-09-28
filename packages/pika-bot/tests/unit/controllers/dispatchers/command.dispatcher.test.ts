import { afterEach, describe, expect, it, vi } from 'vitest';
import { dispatchCommand } from '@/engine/controllers/dispatchers/command.dispatcher.js';

describe('Command Dispatcher reliability', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete process.env['COMMAND_TIMEOUT_MS'];
  });

  it('reports command failures to the user without leaking the internal error', async () => {
    const replyMessage = vi.fn().mockResolvedValue({ messageID: 'notice-1' });
    const logger = { error: vi.fn() };
    const mod = {
      config: { name: 'broken' },
      onCommand: vi.fn().mockRejectedValue(new Error('secret upstream detail')),
    };
    const ctx = {
      mod,
      event: { messageID: 'incoming-1', threadID: 'thread-1' },
      native: { platform: 'telegram', userId: 'owner', sessionId: 'bot-1' },
      logger,
    } as any;
    const api = {
      platform: 'telegram',
      replyMessage,
    } as any;

    await dispatchCommand(
      new Map([['broken', mod]]),
      { name: 'broken', args: [] },
      ctx,
      api,
      'thread-1',
      '/',
    );

    expect(logger.error).toHaveBeenCalled();
    expect(replyMessage).toHaveBeenCalled();
    expect(JSON.stringify(replyMessage.mock.calls)).not.toContain(
      'secret upstream detail',
    );
  });

  it('times out a hanging command and sends a recovery message', async () => {
    vi.useFakeTimers();
    process.env['COMMAND_TIMEOUT_MS'] = '5000';
    const replyMessage = vi.fn().mockResolvedValue({ messageID: 'notice-2' });
    const logger = { error: vi.fn() };
    const mod = {
      config: { name: 'hanging' },
      onCommand: vi.fn(() => new Promise<void>(() => {})),
    };
    const ctx = {
      mod,
      event: { messageID: 'incoming-2', threadID: 'thread-2' },
      native: { platform: 'telegram', userId: 'owner', sessionId: 'bot-2' },
      logger,
    } as any;
    const api = {
      platform: 'telegram',
      replyMessage,
    } as any;

    const execution = dispatchCommand(
      new Map([['hanging', mod]]),
      { name: 'hanging', args: [] },
      ctx,
      api,
      'thread-2',
      '/',
    );
    await vi.advanceTimersByTimeAsync(5_000);
    await execution;

    expect(logger.error).toHaveBeenCalledWith(
      'Command "hanging" failed',
      expect.objectContaining({ error: expect.stringContaining('timed out') }),
    );
    expect(replyMessage).toHaveBeenCalled();
  });
});