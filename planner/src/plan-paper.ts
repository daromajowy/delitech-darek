// Sample the paper, not the overlaid rooms, labels or KNX markers.
export function hasLightPaper(rgba: Uint8ClampedArray): boolean {
  let paper = 0, colour = 0;
  const pixels = rgba.length / 4;
  for (let i = 0; i < rgba.length; i += 4) {
    const low = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
    const high = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (high - low > 38) colour++;
    else if (low >= 204 && rgba[i + 3] >= 240) paper++;
  }
  // Allow cream scans and small coloured annotations. Keep dark drawings
  // and pages with large colour fills in their original palette.
  return paper > pixels * .55 && colour < pixels * .20;
}

export function inspectPaper(canvas: HTMLCanvasElement): boolean {
  try {
    const sample = document.createElement('canvas');
    const size = 96;
    sample.width = sample.height = size;
    const context = sample.getContext('2d', { willReadFrequently: true });
    if (!context) return false;
    context.imageSmoothingEnabled = false;
    context.drawImage(canvas, 0, 0, size, size);
    return hasLightPaper(context.getImageData(0, 0, size, size).data);
  } catch {
    // Pixel reads may be blocked. Keep the original and allow manual selection.
    return false;
  }
}
