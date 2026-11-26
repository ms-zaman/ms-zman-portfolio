/**
 * Contact: a light that answers. A neon ring hovers, gently tilted, over a polished chrome sphere
 * on a low plinth. The ring is the shot's light (no separate tube): it glows in the section's
 * neon, lights the plinth and is mirrored in the sphere. While the visitor types, the Contact
 * form dispatches `studio:pulse`; the renderer brightens every neon by the decaying pulse, so the
 * ring flares and its reflection flares with it, and the ring itself swells a little here.
 */
import { sdSphere, sdTorus } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, pulse, rotX } from '../gpu/kit.ts';

const BALL = 0.3;
const RING = { y: 0.9, major: 0.34, minor: 0.024, tilt: 0.34 } as const;

export const info: SculptureInfo = {
  id: 'contact',
  // The tilted, swaying ring reaches 0.62 m from this centre
  radius: 0.66,
  centreY: 0.52,
  plinth: [0.96, 0.2, 0.96],
  neon: 0xff3d9a,
  view: { spin: 0.22, pitch: 0.1 },
  tube: { from: [0, RING.y, 0], to: [0, RING.y, 0], visible: false, strength: 1.6 },
};

export const sdf = (p: d.v3f, t: number) => {
  'use gpu';
  const ball = d.vec2f(sdSphere(p - d.vec3f(0, BALL, 0), BALL), MATERIALS.chrome);
  // The ring breathes: a slow bob and a slow sway of its tilt; a pulse swells the tube
  const bob = std.sin(t * 0.9) * 0.018;
  const tilt = RING.tilt + std.sin(t * 0.55) * 0.07;
  const q = rotX(p - d.vec3f(0, RING.y + bob, 0), tilt);
  const thick = RING.minor * (1 + std.min(pulse.$, 3) * 0.12);
  const ring = d.vec2f(sdTorus(q, RING.major, thick), MATERIALS.neon);
  return pick(ball, ring);
};
