import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { createRateLimiter } from '@/server/middleware/rate-limit.middleware.js';

describe('REST rate-limit skips', () => {
  it('does not let WhatsApp auth polling consume the shared request budget', () => {
    const limiter = createRateLimiter({
      windowMs: 60_000,
      max: 1,
      skip: (req) =>
        req.method === 'GET' &&
        /\/bots\/[^/]+\/whatsapp-auth(?:\?|$)/.test(req.originalUrl),
    });
    const next = vi.fn();
    const res = {
      setHeader: vi.fn(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;

    const makeRequest = (method: string, originalUrl: string) =>
      ({
        method,
        originalUrl,
        ip: '203.0.113.10',
        socket: { remoteAddress: '203.0.113.10' },
      }) as Request;

    limiter(makeRequest('GET', '/api/v1/bots/session/whatsapp-auth'), res, next);
    expect(next).toHaveBeenCalledTimes(1);

    limiter(makeRequest('POST', '/api/v1/bots/session/whatsapp-auth/pairing-code'), res, next);
    expect(next).toHaveBeenCalledTimes(2);

    limiter(makeRequest('POST', '/api/v1/bots/session/whatsapp-auth/pairing-code'), res, next);
    expect(res.status).toHaveBeenCalledWith(429);
  });
});
