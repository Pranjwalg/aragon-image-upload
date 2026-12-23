// Unit tests for the validation pipeline. No DB / storage needed:
//   npm test
// Face tests use a real portrait: put one at test/fixtures/face.jpg (git-ignored)
// or set FACE_FIXTURE=/path/to/photo.jpg. They are skipped otherwise.
process.env.DATABASE_URL ??= 'postgresql://unused';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { detectImageFormat } from '../src/services/validators/format.js';
import { checkSize } from '../src/services/validators/size.js';
import { blurScore, checkBlur } from '../src/services/validators/blur.js';
import { perceptualHash, hammingDistance, findSimilar } from '../src/services/validators/similarity.js';
import { detectFaces, checkFaces } from '../src/services/validators/faces.js';

const rules = {
  minWidth: 512,
  minHeight: 512,
  minFileSizeBytes: 20 * 1024,
  blurThreshold: 80,
  similarityMaxDistance: 6,
  minFaceAreaRatio: 0.04,
  rejectNoFace: true,
};

// A detailed synthetic "photo": random noise + gradient, so it has real edges.
async function texturedImage(w = 800, h = 800, seed = 1) {
  const buf = Buffer.alloc(w * h * 3);
  let s = seed;
  for (let i = 0; i < buf.length; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    buf[i] = (s >> 16) % 256;
  }
  return sharp(buf, { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer();
}

async function shapesImage(seed) {
  const shapes = Array.from({ length: 12 }, (_, i) => {
    const x = (seed * 97 + i * 131) % 700;
    const y = (seed * 53 + i * 71) % 700;
    const fill = i % 2 ? '#222' : '#eee';
    return `<rect x="${x}" y="${y}" width="${60 + i * 7}" height="${40 + i * 5}" fill="${fill}"/>`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="#888"/>${shapes}</svg>`;
  return sharp(Buffer.from(svg)).jpeg().toBuffer();
}

test('format: detects real type from magic bytes, ignores extension', async () => {
  const png = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#f00' } }).png().toBuffer();
  const jpg = await sharp(png).jpeg().toBuffer();
  const gif = await sharp(png).gif().toBuffer();

  assert.equal((await detectImageFormat(png)).format, 'png');
  assert.equal((await detectImageFormat(jpg)).format, 'jpg');
  assert.equal(await detectImageFormat(gif), null, 'GIF is not allowed');
  assert.equal(await detectImageFormat(Buffer.from('<?php echo 1; ?>')), null, 'script renamed to .jpg is rejected');
});

test('size: rejects low resolution and tiny files', () => {
  assert.equal(checkSize({ width: 1024, height: 1024, sizeBytes: 300_000 }, rules).length, 0);
  assert.match(checkSize({ width: 300, height: 1024, sizeBytes: 300_000 }, rules)[0], /Resolution too low/);
  assert.match(checkSize({ width: 1024, height: 1024, sizeBytes: 5_000 }, rules)[0], /File too small/);
});

test('blur: sharp image passes, blurred copy fails', async () => {
  const sharpImg = await shapesImage(3);
  const blurred = await sharp(sharpImg).blur(8).toBuffer();
  const a = await blurScore(sharpImg);
  const b = await blurScore(blurred);
  assert.ok(a > b * 5, `expected sharp (${a}) >> blurred (${b})`);
  assert.equal(checkBlur(a, rules.blurThreshold).length, 0);
  assert.equal(checkBlur(b, rules.blurThreshold).length, 1);
});

test('similarity: resized / recompressed copy is similar, different image is not', async () => {
  const img = await shapesImage(1);
  const copy = await sharp(img).resize(600).jpeg({ quality: 50 }).toBuffer();
  const other = await shapesImage(42);

  const [h1, h2, h3] = await Promise.all([perceptualHash(img), perceptualHash(copy), perceptualHash(other)]);
  assert.ok(hammingDistance(h1, h2) <= rules.similarityMaxDistance, 'copy should be near-identical');
  assert.ok(hammingDistance(h1, h3) > rules.similarityMaxDistance, 'different image should be far');

  const existing = [{ id: 'a', originalName: 'first.jpg', perceptualHash: h1 }];
  assert.equal(findSimilar(h2, existing, rules.similarityMaxDistance).originalName, 'first.jpg');
  assert.equal(findSimilar(h3, existing, rules.similarityMaxDistance), null);
});

test('faces: rule messages', () => {
  assert.deepEqual(checkFaces({ count: 1, largestAreaRatio: 0.2 }, rules), []);
  assert.match(checkFaces({ count: 2, largestAreaRatio: 0.2 }, rules)[0], /Multiple faces/);
  assert.match(checkFaces({ count: 1, largestAreaRatio: 0.01 }, rules)[0], /too small/);
  assert.match(checkFaces({ count: 0, largestAreaRatio: 0 }, rules)[0], /No face/);
  assert.deepEqual(checkFaces({ count: 0, largestAreaRatio: 0 }, { ...rules, rejectNoFace: false }), []);
});

const fixture = process.env.FACE_FIXTURE || path.join(import.meta.dirname, 'fixtures', 'face.jpg');
const hasFixture = fs.existsSync(fixture);

test('faces (model): one face / two faces / tiny face / no face', { skip: !hasFixture && 'no face fixture' }, async () => {
  const face = await sharp(fixture).rotate().resize(600, 600, { fit: 'cover' }).jpeg().toBuffer();

  const one = await detectFaces(face);
  assert.equal(one.count, 1);
  assert.equal(checkFaces(one, rules).length, 0);

  const two = await sharp({ create: { width: 1200, height: 600, channels: 3, background: '#fff' } })
    .composite([{ input: face, left: 0, top: 0 }, { input: face, left: 600, top: 0 }])
    .jpeg()
    .toBuffer();
  assert.equal((await detectFaces(two)).count, 2);

  const small = await sharp({ create: { width: 3000, height: 3000, channels: 3, background: '#7a8' } })
    .composite([{ input: await sharp(face).resize(300).toBuffer(), left: 1350, top: 1350 }])
    .jpeg()
    .toBuffer();
  assert.match(checkFaces(await detectFaces(small), rules)[0] || '', /too small|No face/);

  assert.equal((await detectFaces(await texturedImage())).count, 0);
});
