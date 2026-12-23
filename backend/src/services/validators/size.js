/** Rule 1: too small in file size or resolution. Pure function, so trivially testable. */
export function checkSize({ width, height, sizeBytes }, { minWidth, minHeight, minFileSizeBytes }) {
  const reasons = [];
  if (width < minWidth || height < minHeight) {
    reasons.push(`Resolution too low (${width}×${height}). Minimum is ${minWidth}×${minHeight}.`);
  }
  if (sizeBytes < minFileSizeBytes) {
    reasons.push(`File too small (${Math.round(sizeBytes / 1024)} KB). Minimum is ${Math.round(minFileSizeBytes / 1024)} KB.`);
  }
  return reasons;
}
