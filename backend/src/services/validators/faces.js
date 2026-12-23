import { createRequire } from 'node:module';
import path from 'node:path';
import sharp from 'sharp';

const require = createRequire(import.meta.url);

// face-api (SSD MobileNet v1) on TensorFlow.js' WASM backend.
// Chosen over @tensorflow/tfjs-node because tfjs-node needs native builds that
// often break on Windows / slim Docker images; WASM runs everywhere, and at a
// 640px input it takes ~0.3-0.5 s per image, fine for a background worker.
const faceapi = require('@vladmandic/face-api/dist/face-api.node-wasm.js');
const wasm = require('@tensorflow/tfjs-backend-wasm');

// 1024px keeps small faces detectable (SSD misses faces under ~40px) at ~2x the cost of 640px.
const DETECT_SIZE = 1024;
let ready = null;

function init() {
  ready ??= (async () => {
    const wasmDir = path.dirname(require.resolve('@tensorflow/tfjs-backend-wasm/package.json'));
    wasm.setWasmPaths(path.join(wasmDir, 'dist') + path.sep);
    await faceapi.tf.setBackend('wasm');
    await faceapi.tf.ready();
    const modelDir = path.join(path.dirname(require.resolve('@vladmandic/face-api/package.json')), 'model');
    await faceapi.nets.ssdMobilenetv1.loadFromDisk(modelDir);
  })();
  return ready;
}

/** Warm the model at boot so the first upload isn't slow. */
export const warmUpFaceModel = init;

/**
 * @returns {Promise<{count:number, largestAreaRatio:number, largestBox:{left,top,width,height}|null}>}
 * largestAreaRatio = biggest face box area / image area (0..1).
 * largestBox is in the input image's pixel coordinates (used to measure blur on the face).
 */
export async function detectFaces(jpeg) {
  await init();
  const { width: origWidth } = await sharp(jpeg).metadata();
  const { data, info } = await sharp(jpeg)
    .resize(DETECT_SIZE, DETECT_SIZE, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const tensor = faceapi.tf.tensor3d(new Uint8Array(data), [info.height, info.width, 3]);
  try {
    const detections = await faceapi.detectAllFaces(tensor, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.6 }));
    const imageArea = info.width * info.height;
    const largest = detections.reduce((best, d) => (!best || d.box.area > best.box.area ? d : best), null);
    const scale = origWidth / info.width;
    return {
      count: detections.length,
      largestAreaRatio: largest ? largest.box.area / imageArea : 0,
      largestBox: largest && {
        left: Math.max(0, Math.round(largest.box.x * scale)),
        top: Math.max(0, Math.round(largest.box.y * scale)),
        width: Math.round(largest.box.width * scale),
        height: Math.round(largest.box.height * scale),
      },
    };
  } finally {
    tensor.dispose(); // avoid leaking WASM memory across jobs
  }
}

/** Rules 5 and 6 (+ "no face", since Aragon's product is headshots). */
export function checkFaces({ count, largestAreaRatio }, { minFaceAreaRatio, rejectNoFace }) {
  // Very small faces (under ~40px after downscaling) aren't detected at all, so this message covers both cases.
  if (count === 0) return rejectNoFace ? ['No face detected. Make sure your face is clearly visible and not too far away.'] : [];
  if (count > 1) return [`Multiple faces detected (${count}). Upload photos with only you in them.`];
  if (largestAreaRatio < minFaceAreaRatio) {
    return [
      `Face is too small (${(largestAreaRatio * 100).toFixed(1)}% of the photo, needs ≥ ${(minFaceAreaRatio * 100).toFixed(0)}%). Move closer or crop.`,
    ];
  }
  return [];
}
