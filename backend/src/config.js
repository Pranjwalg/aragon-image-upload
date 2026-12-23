import 'dotenv/config';
import { z } from 'zod';

// Validate env once at boot so a bad config fails fast instead of mid-request.
const bool = z
  .string()
  .optional()
  .transform((v) => v === undefined || v === 'true');

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().default('./uploads'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),

  MAX_FILE_SIZE_MB: z.coerce.number().positive().default(15),
  MAX_FILES_PER_REQUEST: z.coerce.number().int().positive().default(20),
  QUEUE_CONCURRENCY: z.coerce.number().int().positive().default(2),

  MIN_WIDTH: z.coerce.number().int().default(512),
  MIN_HEIGHT: z.coerce.number().int().default(512),
  MIN_FILE_SIZE_KB: z.coerce.number().default(20),
  BLUR_THRESHOLD: z.coerce.number().default(80),
  SIMILARITY_MAX_DISTANCE: z.coerce.number().int().default(6),
  MIN_FACE_AREA_RATIO: z.coerce.number().default(0.04),
  REJECT_NO_FACE: bool,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.issues);
  process.exit(1);
}
const env = parsed.data;

if (env.STORAGE_DRIVER === 's3' && !env.S3_BUCKET) {
  console.error('STORAGE_DRIVER=s3 requires S3_BUCKET');
  process.exit(1);
}

export const config = {
  port: env.PORT,
  corsOrigin: env.CORS_ORIGIN,
  storage: {
    driver: env.STORAGE_DRIVER,
    localDir: env.LOCAL_STORAGE_DIR,
    s3: {
      bucket: env.S3_BUCKET,
      region: env.S3_REGION || 'us-east-1',
      endpoint: env.S3_ENDPOINT || undefined,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    },
  },
  upload: {
    maxFileSizeBytes: env.MAX_FILE_SIZE_MB * 1024 * 1024,
    maxFiles: env.MAX_FILES_PER_REQUEST,
  },
  queueConcurrency: env.QUEUE_CONCURRENCY,
  validation: {
    minWidth: env.MIN_WIDTH,
    minHeight: env.MIN_HEIGHT,
    minFileSizeBytes: env.MIN_FILE_SIZE_KB * 1024,
    blurThreshold: env.BLUR_THRESHOLD,
    similarityMaxDistance: env.SIMILARITY_MAX_DISTANCE,
    minFaceAreaRatio: env.MIN_FACE_AREA_RATIO,
    rejectNoFace: env.REJECT_NO_FACE,
  },
};
