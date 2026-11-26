/**
 * Where everything stands, worked out once on the CPU from each sculpture's SculptureInfo: the
 * slot's place on the x axis, its plinth, the sculpture's bounding sphere, the neon tube and the
 * framing box the camera fits into the slot's FRAME. The field compiles these numbers in as
 * constants; the director reads them to compose shots.
 */
import { hexToRgb, srgbToLinear } from '@typegpu/color';
import type { SculptureInfo } from '../contract.ts';
import { SPACING } from './schema.ts';

export type Vec3 = [number, number, number];

export interface Placed {
  /** Slot index = position in SHOT_IDS. */
  index: number;
  info: SculptureInfo;
  /** World x of the slot. */
  x: number;
  /** Plinth half extents (0 when there is none) and its top height. */
  plinthHalf: Vec3;
  plinthTop: number;
  /** World centre of the sculpture's bounding sphere, and its radius. */
  bound: Vec3;
  radius: number;
  /** World ends of the tube light, the visible tube's radius (0: light only) and its strength. */
  tubeA: Vec3;
  tubeB: Vec3;
  tubeRadius: number;
  tubeLight: number;
  /** World sphere around the plinth and the sculpture. */
  reach: Vec3;
  reachRadius: number;
  /** The box the camera frames: floor to the top of the piece, and its half width. */
  frameTop: number;
  frameHalfWidth: number;
  /** The slot's neon in linear light (from info.neon; the page's --neon wins at runtime). */
  neon: Vec3;
}

export function neonLinear(hex: number): Vec3 {
  const c = srgbToLinear(hexToRgb(hex));
  return [c.x, c.y, c.z];
}

/** Lays out slot `index` from its sculpture's info. */
export function place(index: number, info: SculptureInfo): Placed {
  const x = index * SPACING;
  const [pw, ph, pd] = info.plinth;
  const r = info.radius;
  const top = ph; // plinth top height (0 without a plinth)
  const bound: Vec3 = [x, top + info.centreY, 0];

  // The tube: by default a horizontal bar hung behind and a little above the piece, so it reads
  // as the studio's practical light and washes the back wall in the section's colour.
  const t = info.tube;
  let a: Vec3;
  let b: Vec3;
  let tubeRadius: number;
  if (t) {
    a = [x + t.from[0], top + t.from[1], t.from[2]];
    b = [x + t.to[0], top + t.to[1], t.to[2]];
    tubeRadius = t.visible === false ? 0 : (t.radius ?? 0.016);
  } else {
    // Close behind the piece and only a little above it, so it is a light on the piece (its spill
    // tints the plinth top and the faces turned to it), not a stroke floating over the shot
    const y = info.centreY + r * 0.78;
    const z = -(r * 0.7 + 0.18);
    const half = Math.max(0.36, r * 0.6);
    a = [x - half, top + y - 0.015, z];
    b = [x + half, top + y + 0.025, z];
    tubeRadius = 0.014;
  }
  const tubeLight = t?.strength ?? 1;

  // The reach holds what the field marches and shades: the plinth and the sculpture (the tube is
  // intersected exactly instead, so it does not widen every ray's march)
  const corners: Vec3[] = [
    [x - pw / 2, 0, -pd / 2],
    [x + pw / 2, top, pd / 2],
    [bound[0] - r, bound[1] - r, -r],
    [bound[0] + r, bound[1] + r, r],
  ];
  const lo: Vec3 = [Infinity, Infinity, Infinity];
  const hi: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const c of corners) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], c[k]);
      hi[k] = Math.max(hi[k], c[k]);
    }
  }
  const reach: Vec3 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const reachRadius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.05;

  // The framed box runs from the floor to the top of the sculpture (or the tube, if the tube sits
  // higher) so the plinth and its shadow stay inside the frame and never reach the text below.
  // info.frame, when given, replaces the sphere's top and radius with the piece's own extent
  const pieceTop = info.frame?.top !== undefined ? top + info.frame.top : bound[1] + r;
  const pieceHalf = info.frame?.halfWidth ?? r;
  const frameTop = Math.max(pieceTop, Math.max(a[1], b[1]) + 0.06);
  const frameHalfWidth = Math.max(pieceHalf, pw / 2, Math.abs(a[0] - x) * 0.85, Math.abs(b[0] - x) * 0.85);

  return {
    index,
    info,
    x,
    plinthHalf: [pw / 2, ph / 2, pd / 2],
    plinthTop: top,
    bound,
    radius: r,
    tubeA: a,
    tubeB: b,
    tubeRadius,
    tubeLight,
    reach,
    reachRadius,
    frameTop,
    frameHalfWidth,
    neon: neonLinear(info.neon),
  };
}
