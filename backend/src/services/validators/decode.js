import sharp from 'sharp';
import heicConvert from 'heic-convert';

// Refuse decompression bombs: a tiny file that decodes to a huge bitmap.
const MAX_INPUT_PIXELS = 50_000_000; // ~50 MP, above any phone camera

/**
 * Turns any accepted upload into one normalised JPEG so every later step
 * (validation, thumbnails, the browser) deals with a single format.
 *
 * HEIC: sharp's prebuilt binaries ship without the patented HEVC decoder, so
 * HEIC is decoded with heic-convert (pure JS/WASM libheif), then handed to sharp.
 */
export async function normalizeToJpeg(buffer, format) {
  let input = buffer;
  if (format === 'heic') {
    input = Buffer.from(await heicConvert({ buffer, format: 'JPEG', quality: 0.95 }));
  }

  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate() // apply EXIF orientation, so width/height and face boxes are "as seen"
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });

  return { jpeg: data, width: info.width, height: info.height };
}

export async function makeThumbnail(jpeg) {
  return sharp(jpeg).resize(400, 400, { fit: 'cover', position: 'attention' }).jpeg({ quality: 80 }).toBuffer();
}
