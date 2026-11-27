/**
 * The portrait formation: his 200 x 200 photo (public/studio/portrait.webp) sampled into dots
 * for the hero's point cloud. Ported from Assembly's formation and re made for the studio:
 *
 * - The plain wall behind him is flood filled away from the edges, so only he gets dots.
 * - Dots go where the detail is (Sobel on luminance): eyes, beard and hair line get the most,
 *   and dots in dense places are smaller, so coverage stays even while detail sharpens.
 * - Each dot takes one of the studio's materials by tone, so the cloud reads on the pale grey:
 *   ink for hair, beard and shadow; clay for skin and the tee; cobalt for the shirt; glaze
 *   only for the real highlights (teeth, the catchlights, the brightest skin).
 * - A shallow relief: brighter dots stand a little proud of the plane, so the cursor's small
 *   camera orbit gives the face some depth.
 *
 * Local space: the photo square is SIDE metres, its bottom edge on the plinth top, centred on x,
 * on the z = 0 plane (origin at the plinth top centre, y up).
 */
import type { CloudDots, CloudSpec } from '../contract.ts';
import { MAT } from '../gpu/schema.ts';

const SRC = '/studio/portrait.webp';
/** The photo's side in metres. */
export const SIDE = 1.0;
/** Dot radius in metres for a size 1 dot (sizes run 0.6 to 1.7 by local density). */
const RADIUS = 0.004;
/** Relief: brightest dots stand this far in front of the darkest, metres. */
const RELIEF = 0.05;
/** Jitter in depth so the cloud is a cloud, not a sheet, metres. */
const THICKNESS = 0.012;
/** Arrival: the first dot leaves at once, the last after about this many seconds; the head forms first. */
const ARRIVE = 1.2;

interface Analysis {
  w: number;
  h: number;
  /** sRGB 0..1, 3 per pixel. */
  rgb: Float32Array;
  /** Cumulative sampling weight per pixel, raster order. */
  cdf: Float64Array;
  /** Dot size per pixel, to keep coverage even where sampling is dense. */
  size: Float32Array;
  /** Subject mask 0..1 per pixel. */
  mask: Float32Array;
}

let analysis: Promise<Analysis> | undefined;

function boxBlur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const xx = x + k;
        if (xx < 0 || xx >= w) continue;
        sum += src[y * w + xx];
        n++;
      }
      tmp[y * w + x] = sum / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      let n = 0;
      for (let k = -r; k <= r; k++) {
        const yy = y + k;
        if (yy < 0 || yy >= h) continue;
        sum += tmp[yy * w + x];
        n++;
      }
      out[y * w + x] = sum / n;
    }
  }
  return out;
}

async function analyse(): Promise<Analysis> {
  const img = new Image();
  img.decoding = 'async';
  img.src = SRC;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('portrait: no 2d context');
  ctx.drawImage(img, 0, 0);
  const pixels = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const rgb = new Float32Array(n * 3);
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = pixels[i * 4] / 255;
    const g = pixels[i * 4 + 1] / 255;
    const b = pixels[i * 4 + 2] / 255;
    rgb[i * 3] = r;
    rgb[i * 3 + 1] = g;
    rgb[i * 3 + 2] = b;
    lum[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // The wall behind him: flood filled from the top and side edges across smooth, pale, near grey
  // pixels (the wall and the shadow his head casts on it). Hair, skin and the patterned shirt
  // stop the fill. Read on a lightly blurred copy, so compression blocks do not stop it.
  const soft3 = [0, 1, 2].map((c) => {
    const channel = new Float32Array(n);
    for (let i = 0; i < n; i++) channel[i] = rgb[i * 3 + c];
    return boxBlur(channel, w, h, 1);
  });
  const sat = new Float32Array(n);
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = soft3[0][i];
    const g = soft3[1][i];
    const b = soft3[2][i];
    sat[i] = Math.max(r, g, b) - Math.min(r, g, b);
    light[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const plain = (i: number) => sat[i] <= 0.15 && light[i] >= 0.3;
  const near = (i: number, j: number) =>
    Math.max(Math.abs(soft3[0][i] - soft3[0][j]), Math.abs(soft3[1][i] - soft3[1][j]), Math.abs(soft3[2][i] - soft3[2][j])) <= 0.03;
  const wall = new Uint8Array(n);
  const queue: number[] = [];
  const start = (i: number) => {
    if (!wall[i] && plain(i)) {
      wall[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < w; x++) start(x);
  for (let y = 0; y < Math.floor(h * 0.8); y++) {
    start(y * w);
    start(y * w + w - 1);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % w;
    const y = (i - x) / w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || wall[j] || !plain(j) || !near(i, j)) continue;
      wall[j] = 1;
      queue.push(j);
    }
  }
  // Keep only the largest region the fill left (him), dropping stray specks of wall
  const label = new Int32Array(n).fill(-1);
  let largest = -1;
  let largestSize = 0;
  for (let seed = 0, next = 0; seed < n; seed++) {
    if (wall[seed] || label[seed] >= 0) continue;
    const id = next++;
    const stack = [seed];
    label[seed] = id;
    let members = 0;
    while (stack.length) {
      const i = stack.pop()!;
      members++;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= n || wall[j] || label[j] >= 0) continue;
        label[j] = id;
        stack.push(j);
      }
    }
    if (members > largestSize) {
      largestSize = members;
      largest = id;
    }
  }
  const subject = new Float32Array(n);
  for (let i = 0; i < n; i++) subject[i] = label[i] === largest ? 1 : 0;
  // A soft edge, a pixel or two wide
  const mask = boxBlur(boxBlur(subject, w, h, 1), w, h, 1);

  // Detail: Sobel on luminance, softened a little
  const edges = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const at = (dx: number, dy: number) => lum[(y + dy) * w + x + dx];
      const gx = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
      const gy = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
      edges[y * w + x] = Math.hypot(gx, gy);
    }
  }
  const detail = boxBlur(edges, w, h, 1);
  let peak = 0;
  for (const v of detail) peak = Math.max(peak, v);
  for (let i = 0; i < n; i++) detail[i] = Math.min(1, detail[i] / (peak * 0.45 || 1));

  // Sampling weight: the subject, more where there is detail; dot size evens out coverage
  const size = new Float32Array(n);
  let detailMean = 0;
  let inside = 0;
  for (let i = 0; i < n; i++) {
    detailMean += (0.6 + 1.2 * detail[i]) * mask[i];
    inside += mask[i];
  }
  detailMean /= inside || 1;
  const cdf = new Float64Array(n);
  let total = 0;
  for (let i = 0; i < n; i++) {
    const busy = 0.6 + 1.2 * detail[i];
    const weight = Math.pow(mask[i], 1.5) * busy;
    size[i] = Math.min(1.7, Math.max(0.6, Math.sqrt(detailMean / busy)));
    total += weight;
    cdf[i] = total;
  }
  for (let i = 0; i < n; i++) cdf[i] /= total || 1;
  return { w, h, rgb, cdf, size, mask };
}

function generator(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** First index whose cumulative weight reaches `u`. */
function search(cdf: Float64Array, u: number) {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (cdf[mid] < u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 0 below `a`, 1 above `b`, smooth between (either order). */
const ramp = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The studio material for a photo colour: a halftone in three tones. Each dot draws its material
 * by chance from the tone, so a skin shadow is clay thickening into ink and a highlight is clay
 * with glaze scattered through it, instead of contour lines where a threshold falls. The shirt
 * (pale blue grey in the photo) is cobalt, with only a little glaze in its lightest pattern, so
 * its edge stays visible against the grey.
 */
function materialOf(r: number, g: number, b: number, chance: number, chance2: number) {
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const blue = b - Math.max(r, g);
  const shirt = blue > 0.03 && l > 0.3;
  if (chance < ramp(l, 0.44, 0.16)) return MAT.ink;
  if (shirt) return chance2 < 0.3 * ramp(l, 0.6, 0.85) ? MAT.glaze : MAT.cobalt;
  if (chance2 < ramp(l, 0.58, 0.84)) return MAT.glaze;
  return MAT.clay;
}

function build(a: Analysis, count: number): CloudDots {
  const { w, h, rgb, cdf } = a;
  const data = new Float32Array(count * 8);
  const random = generator(count * 131 + 17);
  const sample = (fx: number, fy: number, c: number) => {
    const x0 = Math.min(w - 1, Math.max(0, Math.floor(fx)));
    const y0 = Math.min(h - 1, Math.max(0, Math.floor(fy)));
    const x1 = Math.min(w - 1, x0 + 1);
    const y1 = Math.min(h - 1, y0 + 1);
    const tx = Math.min(1, Math.max(0, fx - x0));
    const ty = Math.min(1, Math.max(0, fy - y0));
    const top = rgb[(y0 * w + x0) * 3 + c] * (1 - tx) + rgb[(y0 * w + x1) * 3 + c] * tx;
    const bottom = rgb[(y1 * w + x0) * 3 + c] * (1 - tx) + rgb[(y1 * w + x1) * 3 + c] * tx;
    return top * (1 - ty) + bottom * ty;
  };
  let previous = -1;
  let run = 0;
  let ox1 = 0;
  let oy1 = 0;
  for (let i = 0; i < count; i++) {
    // Stratified along the weight, so each pixel gets its share; inside a pixel, its dots follow
    // a low discrepancy (R2) sequence from a random start, so they never clump
    const pixel = search(cdf, (i + random()) / count);
    if (pixel !== previous) {
      previous = pixel;
      run = 0;
      ox1 = random();
      oy1 = random();
    } else run++;
    const px = (pixel % w) + ((ox1 + run * 0.7548776662) % 1);
    const py = Math.floor(pixel / w) + ((oy1 + run * 0.569840291) % 1);
    const r = sample(px - 0.5, py - 0.5, 0);
    const g = sample(px - 0.5, py - 0.5, 1);
    const b = sample(px - 0.5, py - 0.5, 2);
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const u = px / w;
    const v = py / h;
    const seed = random();
    const o = i * 8;
    data[o] = (u - 0.5) * SIDE;
    data[o + 1] = (1 - v) * SIDE;
    data[o + 2] = (l - 0.5) * RELIEF + (random() - 0.5) * THICKNESS;
    data[o + 3] = RADIUS * a.size[pixel];
    data[o + 4] = materialOf(r, g, b, random(), random());
    // Arrival: random, with the head a little ahead of the shoulders
    data[o + 5] = Math.pow(random(), 1.15) * ARRIVE * (0.75 + 0.5 * v);
    data[o + 6] = seed;
    data[o + 7] = 0;
  }
  return { data, count };
}

export const portrait: CloudSpec = {
  id: 'hero',
  async build(count) {
    analysis ??= analyse();
    return build(await analysis, count);
  },
};
