import { type Request, type Response } from 'express';
import { vi } from 'vitest';

import { skipSessionForApiKeyRequests } from './skipSessionForApiKeyRequests.js';

describe('skipSessionForApiKeyRequests', () => {
  const run = (headers: Record<string, string>, path = '/items/async') => {
    const middleware = vi.fn();
    const next = vi.fn();
    skipSessionForApiKeyRequests(middleware)(
      { headers, path } as unknown as Request,
      {} as Response,
      next,
    );
    return { middleware, next };
  };

  it('skips the middleware for a REST API-key request without a cookie', () => {
    const { middleware, next } = run({ 'x-api-key': 'k' });
    expect(middleware).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith();
  });

  it.each([
    ['a cookie-authenticated request', { cookie: 'connect.sid=s' }, undefined],
    [
      'an API-key request that also sends a cookie',
      { 'x-api-key': 'k', cookie: 'connect.sid=s' },
      undefined,
    ],
    ['a request with neither', {}, undefined],
    ['a GraphQL request with an API key', { 'x-api-key': 'k' }, '/graphql'],
    [
      'a SAML request with an API key',
      { 'x-api-key': 'k' },
      '/saml/login/org-1',
    ],
  ])('runs the middleware for %s', (_name, headers, path) => {
    const { middleware, next } = run(headers, path);
    expect(middleware).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });
});
