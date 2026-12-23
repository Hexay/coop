import { type RequestHandler } from 'express';

// These call req.login/req.logout, which passport.initialize() attaches.
const SESSION_LOGIN_PATHS = ['/graphql', '/saml'];

/**
 * Wraps a session/passport middleware so it doesn't run for REST API-key
 * requests that send no cookie. Those requests can't have a session to load,
 * and the session stack costs ~13% of API server CPU per request.
 */
export function skipSessionForApiKeyRequests(
  middleware: RequestHandler,
): RequestHandler {
  return (req, res, next) => {
    if (
      req.headers['x-api-key'] !== undefined &&
      !req.headers.cookie &&
      !SESSION_LOGIN_PATHS.some((prefix) => req.path.startsWith(prefix))
    ) {
      next();
      return;
    }
    return middleware(req, res, next);
  };
}
