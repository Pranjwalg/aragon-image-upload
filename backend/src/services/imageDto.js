import { storage } from './storage/index.js';

/** Shape returned to clients: hides storage keys, adds URLs. */
export async function toImageDto(img) {
  const url = async (key, variant) => {
    if (!key) return null;
    return (await storage.getUrl(key)) ?? `/api/images/${img.id}/file?variant=${variant}`;
  };

  return {
    id: img.id,
    originalName: img.originalName,
    mimeType: img.mimeType,
    sizeBytes: img.sizeBytes,
    width: img.width,
    height: img.height,
    status: img.status,
    rejectionReasons: img.rejectionReasons,
    metrics: {
      blurScore: img.blurScore,
      faceCount: img.faceCount,
      faceAreaRatio: img.faceAreaRatio,
    },
    thumbnailUrl: await url(img.thumbnailKey, 'thumb'),
    imageUrl: await url(img.processedKey, 'processed'),
    createdAt: img.createdAt,
    updatedAt: img.updatedAt,
  };
}
