export const MAX_FILE_SIZE = 15 * 1024 * 1024; // keep in sync with backend MAX_FILE_SIZE_MB
export const ACCEPT_ATTR = '.jpg,.jpeg,.png,.heic,.heif,image/jpeg,image/png,image/heic,image/heif';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif']);
const ALLOWED_EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif']);

/**
 * Client-side checks: instant feedback and no wasted upload.
 * NOT a security boundary — the server re-checks the real bytes.
 *
 * Windows/Chrome often report HEIC files with an empty MIME type, so the
 * extension is the fallback signal when the MIME is missing.
 * @returns {string|null} rejection reason, or null if OK
 */
export function validateFile(file) {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const typeOk = file.type ? ALLOWED_MIME.has(file.type) : ALLOWED_EXT.has(ext);
  if (!typeOk || !ALLOWED_EXT.has(ext)) {
    return 'Unsupported format. Only JPG, PNG and HEIC are allowed.';
  }
  if (file.size === 0) return 'File is empty.';
  if (file.size > MAX_FILE_SIZE) {
    return `File too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Max is ${MAX_FILE_SIZE / 1024 / 1024} MB.`;
  }
  return null;
}

export function isHeic(file) {
  return /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/.test(file.type);
}
