/**
 * Hero: the sitter. His portrait stands on a low plinth under the key light as a point cloud,
 * assembled live from dots in the studio's materials (the particle pass, gpu/particles.ts; the
 * formation, clouds/portrait.ts). The pink neon hangs behind his head.
 *
 * The distance function here is not drawn: it is a GHOST, a thin slab the shape of his
 * silhouette (head and shoulders) that camera rays pass through but the key light meets as a
 * veil, so the cloud casts a soft shadow on the plinth and the floor and sits in a little
 * contact shade. It is lifted a hair off the plinth so the march never steps from inside it
 * into the plinth.
 */
import { sdRoundedBox3d, sdSphere } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import type { SculptureInfo } from '../contract.ts';
import { MAT } from '../gpu/schema.ts';
import { portrait, SIDE } from '../clouds/portrait.ts';

export const cloud = portrait;

/** The silhouette, in the photo's square (SIDE metres, bottom on the plinth): the head and the shoulders. */
const HEAD = { x: -0.02 * SIDE, y: 0.63 * SIDE, rx: 0.27 * SIDE, ry: 0.32 * SIDE };
const SHOULDERS = { y: 0.13 * SIDE, hx: 0.47 * SIDE, hy: 0.16 * SIDE };
/** Half thickness of the ghost slab, and its lift off the plinth top. */
const HALF = 0.02;
const LIFT = 0.025;
/** The ellipsoid's distance scale back to a lower bound: its smallest semi axis. */
const HEAD_SCALE = Math.min(HEAD.rx, HEAD.ry, HALF * 3);

export const info: SculptureInfo = {
  id: 'hero',
  // Bounds the cloud: the photo square plus its relief and sway
  radius: 0.76,
  centreY: 0.5 * SIDE,
  plinth: [1.02, 0.14, 0.52],
  neon: 0xff3d9a,
  // Nearly level, a portrait lens; no turntable (the cloud sways on its own)
  view: { pitch: 0.05 },
  frame: { top: 1.0 * SIDE, halfWidth: 0.56 },
  // The pink bar hangs behind and just above his head, lighting the crown and the shoulders
  tube: { from: [-0.48, 1.08, -0.46], to: [0.48, 1.1, -0.46], radius: 0.013 },
};

export const sdf = (p: d.v3f, _t: number) => {
  'use gpu';
  const q = p - d.vec3f(0, LIFT, 0);
  // The head: an ellipsoid, as a scaled sphere with its distance scaled back to a lower bound
  const e = (q - d.vec3f(HEAD.x, HEAD.y, 0)) / d.vec3f(HEAD.rx, HEAD.ry, HALF * 3);
  const head = sdSphere(e, 1) * HEAD_SCALE;
  // The shoulders: a flat rounded slab the width of the photo
  const shoulders = sdRoundedBox3d(q - d.vec3f(0, SHOULDERS.y, 0), d.vec3f(SHOULDERS.hx, SHOULDERS.hy, HALF), 0.04);
  const k = 0.08;
  const h = std.saturate(0.5 + (0.5 * (shoulders - head)) / k);
  const body = std.mix(shoulders, head, h) - k * h * (1 - h);
  return d.vec2f(body, MAT.ghost);
};
