import { config } from '../../config.js';
import { LocalStorage } from './localStorage.js';
import { S3Storage } from './s3Storage.js';

/**
 * Storage interface (both drivers implement it):
 *   put(key, buffer, contentType): Promise<void>
 *   get(key): Promise<Buffer>
 *   delete(key): Promise<void>
 *   getUrl(key): Promise<string | null>  // presigned URL, or null => stream via the API
 *   stream(key): Readable                 // only used when getUrl returns null
 *
 * The rest of the app never knows which driver is active, so switching
 * local -> S3 (or R2 / MinIO) is a config change, not a code change.
 */
export const storage =
  config.storage.driver === 's3' ? new S3Storage(config.storage.s3) : new LocalStorage(config.storage.localDir);
