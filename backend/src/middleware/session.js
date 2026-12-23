import { HttpError } from '../lib/errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Auth is out of scope, so each browser generates a random UUID once and sends it
 * as X-Session-Id. Every query is scoped by it, which also prevents one client from
 * reading another's images by guessing ids. In production this becomes the user id
 * from a real auth token, with no other changes.
 * (EventSource can't set headers, so SSE passes it as ?sessionId=.)
 */
export function requireSession(req, _res, next) {
  const id = req.get('x-session-id') || req.query.sessionId;
  if (!id || !UUID.test(id)) return next(new HttpError(401, 'Missing or invalid X-Session-Id header'));
  req.sessionId = id.toLowerCase();
  next();
}
