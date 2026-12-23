import sharp from 'sharp';

/**
 * Rule 3: "too similar to an existing one" via a perceptual difference hash (dHash).
 *
 * Shrink to 9×8 greyscale and record, for each row, whether each pixel is
 * brighter than its right neighbour -> 64 bits. Re-encodes, resizes, small
 * crops and brightness changes barely move the hash, so near-duplicates end
 * up a few bits apart (Hamming distance), while different photos are ~32 apart.
 *
 * Why not a SHA hash: it only catches byte-identical files.
 * Why not CNN embeddings: much better at "same person, different pose", but a
 * model + vector index is overkill for 2 hours. dHash catches what users
 * actually do: upload the same shot twice, or a burst of near-identical frames.
 */
export async function perceptualHash(jpeg) {
  const pixels = await sharp(jpeg).greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let hash = 0n;
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      hash = (hash << 1n) | (pixels[y * 9 + x] > pixels[y * 9 + x + 1] ? 1n : 0n);
    }
  }
  return hash.toString(16).padStart(16, '0');
}

export function hammingDistance(a, b) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let count = 0;
  while (x) {
    count += Number(x & 1n);
    x >>= 1n;
  }
  return count;
}

/** @param existing Array<{id, originalName, perceptualHash}> */
export function findSimilar(hash, existing, maxDistance) {
  let best = null;
  for (const img of existing) {
    const d = hammingDistance(hash, img.perceptualHash);
    if (d <= maxDistance && (!best || d < best.distance)) best = { ...img, distance: d };
  }
  return best;
}
