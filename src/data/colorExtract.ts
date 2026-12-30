/**
 * Pure color extraction & formatting utilities for custom grimoire cover art.
 * Zero DOM or Obsidian imports — testable in Node.
 */

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number): string =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

interface ColorBucket {
  rSum: number;
  gSum: number;
  bSum: number;
  weight: number;
}

function colorDistanceSq(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  // Weighted Euclidean distance for perceptual separation
  return dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
}

/**
 * Extracts up to `maxColors` distinct, visually pleasing hex colors from raw
 * RGBA pixel data (e.g., from a downscaled offscreen canvas).
 */
export function extractDominantHexColors(
  rgba: Uint8ClampedArray | readonly number[],
  maxColors: number = 6
): string[] {
  const buckets = new Map<number, ColorBucket>();

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 180) continue;

    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const luminance = 0.299 * r + 0.587 * g + 0.114 * b;

    // Skip near-pure black/white noise unless nothing else exists
    if (luminance < 12 || luminance > 246) continue;

    // Quantize into 5-bit buckets (32 levels per channel)
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const sat = maxC === 0 ? 0 : (maxC - minC) / maxC;
    // Gently boost richer binding tones without drowning out neutral leather/ivory
    const weight = 1 + sat * 1.4;

    const existing = buckets.get(key);
    if (existing) {
      existing.rSum += r * weight;
      existing.gSum += g * weight;
      existing.bSum += b * weight;
      existing.weight += weight;
    } else {
      buckets.set(key, {
        rSum: r * weight,
        gSum: g * weight,
        bSum: b * weight,
        weight,
      });
    }
  }

  const ranked = Array.from(buckets.values())
    .sort((a, b) => b.weight - a.weight)
    .map((bucket) => ({
      r: bucket.rSum / bucket.weight,
      g: bucket.gSum / bucket.weight,
      b: bucket.bSum / bucket.weight,
    }));

  const selected: { r: number; g: number; b: number }[] = [];
  const minDistSq = 28 * 28;

  for (const cand of ranked) {
    if (selected.length >= maxColors) break;
    const tooClose = selected.some(
      (s) => colorDistanceSq(cand.r, cand.g, cand.b, s.r, s.g, s.b) < minDistSq
    );
    if (!tooClose) {
      selected.push(cand);
    }
  }

  return selected.map((c) => rgbToHex(c.r, c.g, c.b));
}
