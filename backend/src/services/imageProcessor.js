import { prisma } from '../lib/db.js';
import { config } from '../config.js';
import { storage } from './storage/index.js';
import { publishImageUpdate } from './events.js';
import { createKeyedLock } from './queue.js';
import { normalizeToJpeg, makeThumbnail } from './validators/decode.js';
import { checkSize } from './validators/size.js';
import { blurScore, checkBlur } from './validators/blur.js';
import { perceptualHash, findSimilar } from './validators/similarity.js';
import { detectFaces, checkFaces } from './validators/faces.js';
import { toImageDto } from './imageDto.js';

const withSessionLock = createKeyedLock();

/**
 * Pure analysis step: no DB, no storage. Runs every check and collects ALL
 * reasons (instead of stopping at the first) so the user can fix everything in
 * one go. Kept separate from persistence so it can be unit-tested directly.
 */
export async function analyzeImage(buffer, format, rules = config.validation) {
  const { jpeg, width, height } = await normalizeToJpeg(buffer, format);

  // Hash runs alongside face detection; blur waits for the face box so it can measure the face itself.
  const [hash, faces] = await Promise.all([perceptualHash(jpeg), detectFaces(jpeg)]);
  // One face: measure sharpness on the face. Zero/multiple faces are already rejected
  // by the face rule, and a whole-image score there (e.g. a plain wall) only adds noise,
  // so whole-image blur is used only when faces aren't required at all.
  let sharpness = null;
  if (faces.count === 1) sharpness = await blurScore(jpeg, faces.largestBox);
  else if (!rules.rejectNoFace) sharpness = await blurScore(jpeg);

  const reasons = [
    ...checkSize({ width, height, sizeBytes: buffer.length }, rules),
    ...(sharpness === null ? [] : checkBlur(sharpness, rules.blurThreshold)),
    ...checkFaces(faces, rules),
  ];

  return { jpeg, width, height, sharpness, hash, faces, reasons };
}

/** Queue worker: takes an image id in PROCESSING state and moves it to ACCEPTED / REJECTED / FAILED. */
export async function processImage(imageId) {
  const image = await prisma.image.findUnique({ where: { id: imageId } });
  if (!image || image.status !== 'PROCESSING') return;

  try {
    const original = await storage.get(image.originalKey);
    const format = image.mimeType === 'image/heic' ? 'heic' : image.mimeType === 'image/png' ? 'png' : 'jpg';
    const result = await analyzeImage(original, format);

    const processedKey = `processed/${image.id}.jpg`;
    const thumbnailKey = `thumbs/${image.id}.jpg`;
    await Promise.all([
      storage.put(processedKey, result.jpeg, 'image/jpeg'),
      storage.put(thumbnailKey, await makeThumbnail(result.jpeg), 'image/jpeg'),
    ]);

    // Similarity must compare against images accepted *before* this one, so the
    // read + final write happen under a per-session lock. Without it, two copies
    // of the same photo processed concurrently could both be accepted.
    const updated = await withSessionLock(image.sessionId, async () => {
      const reasons = [...result.reasons];
      const accepted = await prisma.image.findMany({
        where: { sessionId: image.sessionId, status: 'ACCEPTED', perceptualHash: { not: null } },
        select: { id: true, originalName: true, perceptualHash: true },
      });
      const match = findSimilar(result.hash, accepted, config.validation.similarityMaxDistance);
      if (match) reasons.push(`Too similar to "${match.originalName}" which you already uploaded.`);

      return prisma.image.update({
        where: { id: image.id },
        data: {
          status: reasons.length ? 'REJECTED' : 'ACCEPTED',
          rejectionReasons: reasons,
          width: result.width,
          height: result.height,
          processedKey,
          thumbnailKey,
          perceptualHash: result.hash,
          blurScore: result.sharpness,
          faceCount: result.faces.count,
          faceAreaRatio: result.faces.largestAreaRatio,
        },
      });
    });

    publishImageUpdate(image.sessionId, await toImageDto(updated));
  } catch (err) {
    console.error(`[processor] ${imageId}`, err);
    const failed = await prisma.image.update({
      where: { id: image.id },
      data: {
        status: 'FAILED',
        // Corrupt / truncated files land here; tell the user something actionable.
        rejectionReasons: ['We could not read this image. The file may be corrupted.'],
      },
    });
    publishImageUpdate(image.sessionId, await toImageDto(failed));
  }
}
