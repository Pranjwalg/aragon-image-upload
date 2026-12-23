import { EventEmitter } from 'node:events';

/**
 * In-process pub/sub used to push status changes to the browser over SSE.
 * Each session only receives events for its own images.
 *
 * Tradeoff: works for a single API instance. With several instances behind a
 * load balancer this would move to Redis pub/sub (or Postgres LISTEN/NOTIFY).
 */
const bus = new EventEmitter();
bus.setMaxListeners(0);

export function publishImageUpdate(sessionId, image) {
  bus.emit(`session:${sessionId}`, image);
}

export function subscribe(sessionId, listener) {
  const channel = `session:${sessionId}`;
  bus.on(channel, listener);
  return () => bus.off(channel, listener);
}
