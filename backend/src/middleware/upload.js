import multer from 'multer';
import { config } from '../config.js';

/**
 * Files are held in memory (bounded by the size + count limits below) and only
 * written to storage after the magic-byte check passes, so nothing unvalidated
 * ever touches disk/S3. For very large files a presigned direct-to-S3 upload would
 * be the next step (see README).
 */
export const uploadImages = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: config.upload.maxFileSizeBytes,
    files: config.upload.maxFiles,
    fields: 5,
  },
}).array('images', config.upload.maxFiles);
