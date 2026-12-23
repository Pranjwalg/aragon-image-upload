import { fileTypeFromBuffer } from 'file-type';

// Canonical formats we accept, keyed by what file-type detects from magic bytes.
const ALLOWED = {
  jpg: { format: 'jpg', mime: 'image/jpeg' },
  png: { format: 'png', mime: 'image/png' },
  heic: { format: 'heic', mime: 'image/heic' },
  heif: { format: 'heic', mime: 'image/heic' }, // same container; iPhones label both
};

/**
 * Detects the real type from the file's bytes. The client-supplied extension and
 * Content-Type are ignored on purpose: both are trivially spoofable.
 * @returns {{format:'jpg'|'png'|'heic', mime:string} | null}
 */
export async function detectImageFormat(buffer) {
  const type = await fileTypeFromBuffer(buffer);
  return (type && ALLOWED[type.ext]) || null;
}
