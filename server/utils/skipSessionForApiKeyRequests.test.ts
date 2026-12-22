import { type Request, type Response } from 'express';
import { vi } from 'vitest';

import { skipSessionForApiKeyRequests } from './skipSessionForApiKeyRequests.js';

describe('skipSessionForApiKeyRequests', () => {
  const run = (headers: Record<string, string>) => {
    const middleware = vi.fn();
    const next = vi.fn();
    skipSessionForApiKeyRequests(middleware)(
      { headers } as unknown as Request,
      {} as Response,
      next,
    );
    return { middleware, next };
  };

  it('skips the middleware for an API-key request without a cookie', () => {
    const { middleware, next } = run({ 'x-api-key': 'k' });
    expect(middleware).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith();
  });

  it.each([
    ['a cookie-authenticated request', { cookie: 'connect.sid=s' }],
    [
      'an API-key request that also sends a cookie',
      { 'x-api-key': 'k', cookie: 'connect.sid=s' },
    ],
    ['a request with neither', {}],
  ])('runs the middleware for %s', (_name, headers) => {
    const { middleware, next } = run(headers);
    expect(middleware).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});
