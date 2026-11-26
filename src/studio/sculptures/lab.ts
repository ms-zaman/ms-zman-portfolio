/**
 * Notebook: the experimental piece. A round bottomed flask in frosted glass, resting on a cork
 * ring on a low plinth, with a cobalt blob inside that slowly changes shape: four spheres on slow,
 * unrelated orbits, melted together with a smooth union, like something still being worked out.
 *
 * The flask is a thin, see through shell in the renderer's `glass` material (MAT.glass): the
 * camera ray is veiled by it and goes on through, so the blob shows inside, softened. The neck is
 * open at the top, with a rolled lip.
 */
import { opSmoothUnion, sdCappedCylinder, sdSphere, sdTorus } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick } from '../gpu/kit.ts';
import { MAT } from '../gpu/schema.ts';

/** The cork ring the flask rests on. */
const CORK = { major: 0.13, minor: 0.032 } as const;
/** The bulb: radius, and its centre resting in the ring. */
const BULB_R = 0.27;
const BULB_Y = 0.012 + Math.sqrt((BULB_R + CORK.minor) ** 2 - CORK.major ** 2);
/** The neck: radius, top height, the lip's tube, and the glass's thickness. */
const NECK_R = 0.062;
const NECK_TOP = BULB_Y + BULB_R + 0.22;
const LIP = 0.012;
const WALL = 0.007;
/** The blob: where it floats and how far its parts wander. */
const BLOB_Y = BULB_Y - 0.02;

export const info: SculptureInfo = {
  id: 'lab',
  // From the cork ring at the plinth top to the lip, with room for the ring's outer edge
  centreY: 0.44,
  radius: 0.5,
  plinth: [0.7, 0.26, 0.7],
  neon: 0x9b6bff,
  view: { pitch: 0.12, yaw: -0.18 },
  // An upright tube at the back left of the plinth: a side light on the glass and the cork,
  // standing clear of the flask's neck (a bar overhead crossed it from this camera)
  tube: { from: [-0.29, 0.04, -0.26], to: [-0.29, 0.7, -0.26], radius: 0.012, strength: 1.1 },
};

export const sdf = (p: d.v3f, t: number) => {
  'use gpu';
  // Cork: a squat ring of terracotta under the bulb
  const ringP = p - d.vec3f(0, CORK.minor * 0.82, 0);
  const cork = d.vec2f(sdTorus(d.vec3f(ringP.x, ringP.y * 1.22, ringP.z), CORK.major, CORK.minor) / 1.22, MATERIALS.clay);

  // Glass: the bulb and the neck melted together, hollowed to a thin wall, opened at the top
  const bulb = sdSphere(p - d.vec3f(0, BULB_Y, 0), BULB_R);
  const neckH = (NECK_TOP - BULB_Y) * 0.5;
  const neck = sdCappedCylinder(p - d.vec3f(0, BULB_Y + neckH, 0), NECK_R, neckH);
  const body = opSmoothUnion(bulb, neck, 0.07);
  const shell = std.max(std.abs(body) - WALL, p.y - NECK_TOP);
  const lip = sdTorus(p - d.vec3f(0, NECK_TOP, 0), NECK_R, LIP);
  const glass = d.vec2f(std.min(shell, lip), MAT.glass);

  // The blob: four spheres drifting on slow orbits, never quite repeating
  const s = t * 0.32;
  const c = d.vec3f(0, BLOB_Y, 0);
  const a = sdSphere(p - c - d.vec3f(std.sin(s * 1.1) * 0.07, std.sin(s * 0.7) * 0.05, std.cos(s * 0.9) * 0.06), 0.115);
  const b = sdSphere(p - c - d.vec3f(std.cos(s * 0.8 + 1.7) * 0.08, std.sin(s * 1.3 + 0.4) * 0.06, std.sin(s * 0.6) * 0.07), 0.094);
  const e = sdSphere(p - c - d.vec3f(std.sin(s * 0.5 + 3.1) * 0.06, std.cos(s * 0.9 + 2.2) * 0.07 + 0.03, std.cos(s * 1.2 + 0.8) * 0.05), 0.082);
  const f = sdSphere(p - c - d.vec3f(std.cos(s * 1.4 + 4.0) * 0.05, std.sin(s * 0.6 + 5.0) * 0.05 - 0.04, std.sin(s * 1.0 + 2.6) * 0.08), 0.072);
  const blob = opSmoothUnion(opSmoothUnion(a, b, 0.07), opSmoothUnion(e, f, 0.07), 0.08);

  return pick(pick(cork, glass), d.vec2f(blob, MATERIALS.cobalt));
};
