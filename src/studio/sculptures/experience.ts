/**
 * Record: three roles as three slabs stacked like books, newest on top. Each slab's thickness is
 * the time spent in that role (content.ts `roles`): Nov 2022 to Nov 2026 is 48 months, Jan to Oct
 * 2022 and Jan to Oct 2021 are 10 months each, so the top slab is 4.8 times the others. Cobalt
 * glaze on top (the current role), off white glaze in the middle, terracotta at the bottom; each
 * a little smaller than the one below, nudged and turned a few degrees, the way a stack settles.
 */
import { sdRoundedBox3d } from '@typegpu/sdf';
import { d } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, rotY } from '../gpu/kit.ts';

/** Metres of slab per month in a role. */
const MONTH = 0.0078;
const ROUND = 0.02;
/** Each slab sinks this far into the one below, so the seams read as clean creases. */
const SINK = 0.002;

/** Half extents and placement of each slab, bottom to top. */
const CLAY_H = (10 * MONTH) / 2;
const GLAZE_H = (10 * MONTH) / 2;
const COBALT_H = (48 * MONTH) / 2;

const CLAY = { w: 0.33, h: CLAY_H, d: 0.23, y: CLAY_H, x: 0, z: 0 } as const;
const GLAZE = { w: 0.31, h: GLAZE_H, d: 0.22, y: CLAY_H * 2 + GLAZE_H - SINK, x: 0.024, z: 0.014, turn: 0.075 } as const;
const COBALT = { w: 0.29, h: COBALT_H, d: 0.205, y: CLAY_H * 2 + GLAZE_H * 2 + COBALT_H - SINK * 2, x: -0.018, z: -0.01, turn: -0.06 } as const;

/** Top of the stack above the plinth. */
const TOP = CLAY_H * 2 + GLAZE_H * 2 + COBALT_H * 2 - SINK * 2;

export const info: SculptureInfo = {
  id: 'experience',
  // Half the stack's height above the plinth, and enough to hold the turned corners
  centreY: TOP / 2,
  radius: 0.52,
  plinth: [0.86, 0.2, 0.64],
  neon: 0xff3d9a,
  view: { yaw: 0.42, pitch: 0.12, spin: 0.1 },
  // A short bar hung close behind and a little above the stack, so its pink falls on the slabs (shifted to sit centred from the camera's angle),
  // so the portrait frame keeps it whole
  tube: { from: [-0.1, TOP + 0.2, -0.36], to: [0.5, TOP + 0.2, -0.36] },
};

export const sdf = (p: d.v3f, _t: number) => {
  'use gpu';
  const a = p - d.vec3f(CLAY.x, CLAY.y, CLAY.z);
  const clay = d.vec2f(sdRoundedBox3d(a, d.vec3f(CLAY.w, CLAY.h, CLAY.d), ROUND), MATERIALS.clay);
  const b = rotY(p - d.vec3f(GLAZE.x, GLAZE.y, GLAZE.z), GLAZE.turn);
  const glaze = d.vec2f(sdRoundedBox3d(b, d.vec3f(GLAZE.w, GLAZE.h, GLAZE.d), ROUND), MATERIALS.glaze);
  const c = rotY(p - d.vec3f(COBALT.x, COBALT.y, COBALT.z), COBALT.turn);
  const cobalt = d.vec2f(sdRoundedBox3d(c, d.vec3f(COBALT.w, COBALT.h, COBALT.d), ROUND), MATERIALS.cobalt);
  return pick(pick(clay, glaze), cobalt);
};
