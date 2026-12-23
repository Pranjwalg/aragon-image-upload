import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export class S3Storage {
  constructor({ bucket, region, endpoint, accessKeyId, secretAccessKey }) {
    this.bucket = bucket;
    this.client = new S3Client({
      region,
      endpoint,
      forcePathStyle: Boolean(endpoint), // MinIO / R2
      credentials: accessKeyId ? { accessKeyId, secretAccessKey } : undefined,
    });
  }

  async put(key, buffer, contentType) {
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buffer, ContentType: contentType }),
    );
  }

  async get(key) {
    const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
    return Buffer.from(await res.Body.transformToByteArray());
  }

  async delete(key) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  // Bucket stays private; clients get short-lived presigned URLs so image bytes
  // never pass through our API servers.
  async getUrl(key) {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), { expiresIn: 300 });
  }

  stream() {
    throw new Error('S3Storage serves files via presigned URLs');
  }
}
