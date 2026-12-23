import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';
import { requireSession } from './middleware/session.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { imagesRouter, eventsHandler } from './routes/images.js';

export function createApp({ queue }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: config.corsOrigin, allowedHeaders: ['Content-Type', 'X-Session-Id'] }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => res.json({ ok: true, queue: queue.stats() }));

  // Uploads are the expensive endpoint, so they get a tighter limit.
  const uploadLimiter = rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false });
  app.post('/api/images', uploadLimiter);

  app.get('/api/events', requireSession, eventsHandler);
  app.use('/api/images', requireSession, imagesRouter({ queue }));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
