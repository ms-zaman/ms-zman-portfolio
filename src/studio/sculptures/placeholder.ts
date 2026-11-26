/**
 * The stand in: a rounded cube in off white glaze, balanced on one corner on a small satin black
 * sphere. The renderer uses it for any shot that has no registered sculpture yet (registry.ts
 * copies this info with the shot's own id and neon).
 */
import { sdRoundedBox3d, sdSphere } from '@typegpu/sdf';
import { d } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, rotX, rotY } from '../gpu/kit.ts';

const BALL = 0.17;
const CUBE = 0.2;
const ROUND = 0.045;
/** Stands a cube on a corner: its body diagonal turned upright (atan(sqrt 2) about x, then 45 degrees about y). */
const TILT = Math.atan(Math.SQRT2);
/** Cube centre above the plinth top: the ball's top plus the cube's (rounded) corner reach. */
const CUBE_Y = BALL * 2 + (CUBE - ROUND) * Math.sqrt(3) + ROUND - 0.006;

export const info: SculptureInfo = {
  id: 'hero',
  radius: 0.52,
  centreY: 0.5,
  plinth: [0.62, 0.46, 0.62],
  neon: 0xff3d9a,
  view: { spin: 0.16 },
};

export const sdf = (p: d.v3f, _t: number) => {
  'use gpu';
  const ball = d.vec2f(sdSphere(p - d.vec3f(0, BALL, 0), BALL), MATERIALS.ink);
  const q = rotY(rotX(p - d.vec3f(0, CUBE_Y, 0), TILT), Math.PI / 4);
  const cube = d.vec2f(sdRoundedBox3d(q, d.vec3f(CUBE), ROUND), MATERIALS.glaze);
  return pick(ball, cube);
};
