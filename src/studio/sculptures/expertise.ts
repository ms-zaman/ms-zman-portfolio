/**
 * Expertise: six methods, six forms in a row on one long, low plinth, in content.ts order (M1 on
 * the left). Each is a basic solid in its own material, a sample case of the studio's glazes:
 *
 *   M1 sphere, cobalt glaze     M2 rounded cube, off white glaze   M3 ring on edge, chrome
 *   M4 capsule, terracotta      M5 cone, frosted glass             M6 octahedron on a point, ink
 *
 * They stand at the centres of six equal columns across the wide frame. The neon is a long tube
 * low on the back wall behind the row, so every form has a thin warm rim on the far side.
 */
import { sdCapsule, sdRoundedBox3d, sdSphere, sdTorus } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import { expertise } from '../../components/studio/content.ts';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, rotX, rotY, rotZ } from '../gpu/kit.ts';

/** Centre to centre spacing of the six forms (one column of the frame each). */
const STEP = 0.44;
const X = expertise.map((_, i) => (i - (expertise.length - 1) / 2) * STEP);
const PLINTH: [number, number, number] = [STEP * expertise.length, 0.2, 0.46];

/** The forms' sizes, metres. Heights stay within 0.24 to 0.34 so the row reads as one set. */
const BALL = 0.128;
const CUBE = 0.105;
const CUBE_ROUND = 0.026;
const RING = { major: 0.118, minor: 0.036 } as const;
const PILL = { r: 0.088, h: 0.34 } as const;
const CONE = { r: 0.132, h: 0.31, round: 0.012 } as const;
const OCTA = 0.158;
/** The octahedron stands on one point: its centre is one half diagonal up. */
const OCTA_Y = OCTA;

/** Highest point of the row above the plinth top (the capsule). */
const TOP = PILL.h;

export const info: SculptureInfo = {
  id: 'expertise',
  // Holds the row's far top corners: hypot(1.26, 0.17, 0.17) = 1.28
  radius: 1.31,
  centreY: 0.17,
  plinth: PLINTH,
  neon: 0xffad1f,
  view: { pitch: 0.12 },
  frame: { top: TOP + 0.2, halfWidth: PLINTH[0] / 2 - 0.05, pan: true },
  // A long tube close behind the row, just over the tallest form, so every form has a warm rim
  // and the plinth top catches the amber
  tube: {
    from: [-1.06, 0.44, -0.6],
    to: [1.06, 0.44, -0.6],
    radius: 0.011,
    strength: 1.1,
  },
};

/** A cone standing on its base at y = 0, apex up, with softened edges. */
const cone = (p: d.v3f) => {
  'use gpu';
  const k = CONE.round;
  const q = d.vec2f(CONE.r - k * 1.6, -(CONE.h - k * 2.6));
  const w = d.vec2f(std.length(d.vec2f(p.x, p.z)), p.y - k - (CONE.h - k * 2.6));
  const a = w - q * std.clamp(std.dot(w, q) / std.dot(q, q), 0, 1);
  const b = w - q * d.vec2f(std.clamp(w.x / q.x, 0, 1), 1);
  const dist = std.sqrt(std.min(std.dot(a, a), std.dot(b, b)));
  const s = std.max(w.y * q.x - w.x * q.y, q.y - w.y);
  return dist * std.sign(s) - k;
};

export const sdf = (p: d.v3f, _t: number) => {
  'use gpu';
  const ball = d.vec2f(sdSphere(p - d.vec3f(X[0], BALL, 0), BALL), MATERIALS.cobalt);
  const cq = rotY(p - d.vec3f(X[1], CUBE, 0), 0.42);
  const cube = d.vec2f(sdRoundedBox3d(cq, d.vec3f(CUBE), CUBE_ROUND), MATERIALS.glaze);
  // The ring stands on edge, turned a little off the camera so its depth shows
  const rq = rotX(rotY(p - d.vec3f(X[2], RING.major + RING.minor, 0), 0.38), Math.PI / 2);
  const ring = d.vec2f(sdTorus(rq, RING.major, RING.minor), MATERIALS.chrome);
  const pill = d.vec2f(
    sdCapsule(p, d.vec3f(X[3], PILL.r, 0), d.vec3f(X[3], PILL.h - PILL.r, 0), PILL.r),
    MATERIALS.clay,
  );
  const cn = d.vec2f(cone(p - d.vec3f(X[4], 0, 0)), MATERIALS.frosted);
  // An octahedron on one point, given a quarter turn so two faces meet the light differently
  const oq = std.abs(rotZ(rotY(p - d.vec3f(X[5], OCTA_Y, 0), 0.5), 0.04));
  const octa = d.vec2f((oq.x + oq.y + oq.z - OCTA) * 0.57735027, MATERIALS.ink);
  return pick(pick(pick(ball, cube), pick(ring, pill)), pick(cn, octa));
};
