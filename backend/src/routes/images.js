import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { prisma } from '../lib/db.js';
import { HttpError } from '../lib/errors.js';
import { storage } from '../services/storage/index.js';
import { subscribe } from '../services/events.js';
import { toImageDto } from '../services/imageDto.js';
import { detectImageFormat } from '../services/validators/format.js';
import { uploadImages } from '../middleware/upload.js';

export function imagesRouter({ queue }) {
  const router = Router();

  /**
   * POST /api/images  (multipart, field "images", up to N files)
   * Responds 202 immediately: each file is stored and queued, heavy validation
   * runs in the background and results are pushed over SSE.
   */
  router.post('/', uploadImages, async (req, res, next) => {
    try {
      const files = req.files || [];
      if (!files.length) throw new HttpError(400, 'No images uploaded. Use the "images" field.');

      const results = await Promise.all(
        files.map(async (file) => {
          const id = randomUUID();
          const originalName = sanitizeName(file.originalname);
          const detected = await detectImageFormat(file.buffer);

          // Rule 2 (format) is decided synchronously from the magic bytes:
          // the file is rejected without ever being stored.
          if (!detected) {
            return prisma.image.create({
              data: {
                id,
                sessionId: req.sessionId,
                originalName,
                mimeType: (file.mimetype || 'unknown').slice(0, 64),
                sizeBytes: file.size,
                status: 'REJECTED',
                rejectionReasons: ['Unsupported format. Only JPG, PNG and HEIC are allowed.'],
              },
            });
          }

          const originalKey = `originals/${id}.${detected.format}`;
          await storage.put(originalKey, file.buffer, detected.mime);
          return prisma.image.create({
            data: {
              id,
              sessionId: req.sessionId,
              originalName,
              mimeType: detected.mime,
              sizeBytes: file.size,
              originalKey,
              status: 'PROCESSING',
            },
          });
        }),
      );

      // Enqueue only after the rows are committed, so the worker always finds them.
      results.filter((r) => r.status === 'PROCESSING').forEach((r) => queue.enqueue(r.id));
      res.status(202).json({ images: await Promise.all(results.map(toImageDto)) });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/images?status=ACCEPTED&limit=50&cursor=<id>
   * Cursor pagination (not offset) so it stays fast with large galleries.
   */
  const listQuery = z.object({
    status: z.enum(['PROCESSING', 'ACCEPTED', 'REJECTED', 'FAILED']).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().uuid().optional(),
  });

  router.get('/', async (req, res, next) => {
    try {
      const q = listQuery.safeParse(req.query);
      if (!q.success) throw new HttpError(400, 'Invalid query', q.error.issues);
      const { status, limit, cursor } = q.data;

      const rows = await prisma.image.findMany({
        where: { sessionId: req.sessionId, ...(status && { status }) },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor && { cursor: { id: cursor }, skip: 1 }),
      });
      const hasMore = rows.length > limit;
      const page = hasMore ? rows.slice(0, limit) : rows;
      res.json({
        images: await Promise.all(page.map(toImageDto)),
        nextCursor: hasMore ? page[page.length - 1].id : null,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      res.json(await toImageDto(await findOwned(req)));
    } catch (err) {
      next(err);
    }
  });

  /** GET /api/images/:id/file?variant=thumb|processed — streams (local) or redirects to a presigned URL (S3). */
  router.get('/:id/file', async (req, res, next) => {
    try {
      const image = await findOwned(req);
      const key = req.query.variant === 'thumb' ? image.thumbnailKey : image.processedKey;
      if (!key) throw new HttpError(404, 'File not ready');

      const url = await storage.getUrl(key);
      if (url) return res.redirect(302, url);

      res.set({
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      });
      storage.stream(key).on('error', next).pipe(res);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const image = await findOwned(req);
      await prisma.image.delete({ where: { id: image.id } });
      // Best effort: a missing object shouldn't fail the delete.
      await Promise.allSettled(
        [image.originalKey, image.processedKey, image.thumbnailKey].filter(Boolean).map((k) => storage.delete(k)),
      );
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/** GET /api/events?sessionId=... — Server-Sent Events stream of status changes. */
export function eventsHandler(req, res) {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');

  const unsubscribe = subscribe(req.sessionId, (image) => {
    res.write(`event: image\ndata: ${JSON.stringify(image)}\n\n`);
  });
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 25_000); // keep proxies from closing it

  // res (not req): on recent Node versions req 'close' fires as soon as the GET body is read.
  res.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}

async function findOwned(req) {
  if (!z.string().uuid().safeParse(req.params.id).success) throw new HttpError(400, 'Invalid image id');
  // Scoped by session: someone else's id returns 404, not 403, so ids can't be probed.
  const image = await prisma.image.findFirst({ where: { id: req.params.id, sessionId: req.sessionId } });
  if (!image) throw new HttpError(404, 'Image not found');
  return image;
}

function sanitizeName(name = 'image') {
  // Only used for display; strip path parts and control characters.
  const base = name.split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f]/g, '');
  return (base || 'image').slice(0, 255);
}
