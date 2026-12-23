import sharp from 'sharp';

const ANALYSIS_SIZE = 512;
const FACE_ANALYSIS_SIZE = 256; // faces are normalised to the same size so scores are comparable

/**
 * Rule 4: blur detection via variance of the Laplacian.
 *
 * The Laplacian highlights edges; a sharp photo has many strong edges (high
 * variance), a blurry one has few (low variance). It's the standard cheap
 * heuristic (same idea as OpenCV's cv2.Laplacian(...).var()).
 *
 * The image is first downscaled to a fixed size so the score doesn't depend on
 * resolution (a 12 MP photo and a 1 MP photo of the same scene score alike).
 * Computed in JS on raw pixels because sharp's convolve clamps negative values.
 *
 * When a face box is given, only the face is measured. Otherwise a sharp
 * headshot on a plain studio background scores "blurry" (the background has no
 * edges), and a sharp background can hide a blurry face. The face is what matters.
 */
export async function blurScore(jpeg, region) {
  let img = sharp(jpeg);
  if (region) {
    const { width: W, height: H } = await img.metadata();
    const left = Math.max(0, Math.min(region.left, W - 1));
    const top = Math.max(0, Math.min(region.top, H - 1));
    img = sharp(jpeg).extract({
      left,
      top,
      width: Math.max(1, Math.min(region.width, W - left)),
      height: Math.max(1, Math.min(region.height, H - top)),
    });
  }
  const { data, info } = await img
    .greyscale()
    .resize(region ? FACE_ANALYSIS_SIZE : ANALYSIS_SIZE, region ? FACE_ANALYSIS_SIZE : ANALYSIS_SIZE, {
      fit: 'inside',
      withoutEnlargement: true, // upscaling a small crop would itself blur it and fake a low score
    })
    .raw()
    .toBuffer({ resolveWithObject: true });

  const { width: w, height: h } = info;
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = data[i - w] + data[i + w] + data[i - 1] + data[i + 1] - 4 * data[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export function checkBlur(score, threshold) {
  return score < threshold ? [`Image looks blurry (sharpness ${score.toFixed(0)}, needs ≥ ${threshold}).`] : [];
}
