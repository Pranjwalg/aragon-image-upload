import multer from 'multer';
import { HttpError } from '../lib/errors.js';
import { config } from '../config.js';

export function notFound(_req, _res, next) {
  next(new HttpError(404, 'Not found'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    const messages = {
      LIMIT_FILE_SIZE: `File too large. Max ${config.upload.maxFileSizeBytes / 1024 / 1024} MB per image.`,
      LIMIT_FILE_COUNT: `Too many files. Max ${config.upload.maxFiles} per upload.`,
      LIMIT_UNEXPECTED_FILE: 'Unexpected field. Send files under the "images" field.',
    };
    return res.status(413).json({ error: messages[err.code] || err.message });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  console.error(err);
  res.status(500).json({ error: 'Internal server error' }); // never leak stack traces
}
