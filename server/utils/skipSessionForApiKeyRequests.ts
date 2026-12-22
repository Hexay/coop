import { type RequestHandler } from 'express';

/**
 * Wraps a session/passport middleware so it doesn't run for API-key requests
 * that send no cookie. Those requests can't have a session to load, and the
 * session stack costs ~13% of API server CPU per request.
 */
export function skipSessionForApiKeyRequests(
  middleware: RequestHandler,
): RequestHandler {
  return (req, res, next) => {
    if (req.headers['x-api-key'] !== undefined && !req.headers.cookie) {
      next();
      return;
    }
    return middleware(req, res, next);
  };
}
