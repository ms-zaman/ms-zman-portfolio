/**
 * Helpers and inputs for sculptors' distance functions (all 'use gpu'). Import what you need:
 *
 *   import { pick, rotY, pulse } from '../gpu/kit.ts';
 *
 * `pick(a, b)` keeps the nearer of two (distance, material) pairs. `rotX/rotY/rotZ(p, angle)`
 * turn a point (turn the point by -angle to turn the shape by +angle). `pulse.$` is the contact
 * pulse, 0 at rest and up to ~3 right after a `studio:pulse` event, decaying in about a second.
 */
import { d, std, tgpu } from 'typegpu';

/** The decaying `studio:pulse` strength. The scene fills it; reads 0 elsewhere. */
export const pulse = tgpu.accessor(d.f32, 0);

/** The nearer of two (distance, material id) pairs. */
export const pick = (a: d.v2f, b: d.v2f) => {
  'use gpu';
  return std.select(a, b, b.x < a.x);
};

/** Turns `p` about the x axis by `angle` radians. */
export const rotX = (p: d.v3f, angle: number) => {
  'use gpu';
  const c = std.cos(angle);
  const s = std.sin(angle);
  return d.vec3f(p.x, c * p.y - s * p.z, s * p.y + c * p.z);
};

/** Turns `p` about the y axis by `angle` radians. */
export const rotY = (p: d.v3f, angle: number) => {
  'use gpu';
  const c = std.cos(angle);
  const s = std.sin(angle);
  return d.vec3f(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
};

/** Turns `p` about the z axis by `angle` radians. */
export const rotZ = (p: d.v3f, angle: number) => {
  'use gpu';
  const c = std.cos(angle);
  const s = std.sin(angle);
  return d.vec3f(c * p.x - s * p.y, s * p.x + c * p.y, p.z);
};
