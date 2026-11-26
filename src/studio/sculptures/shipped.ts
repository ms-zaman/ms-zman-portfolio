/**
 * Shipped: seven slender columns on one long, low plinth, one per release in content.ts. They
 * stand along x by release date, newest on the left (the way the ledger below reads, newest
 * first), so the November run crowds together (the two releases of 10 Nov 2026 almost touch).
 * They are all one height, a row of releases rather than a chart that would imply a growing
 * number; only the newest, in chrome, stands a little taller so the eye finds it first. The
 * glaze alternates off white and cobalt. The section's neon is a
 * thin tube along the plinth's front lip, so the light comes up from the front edge and grazes
 * the foot of every column.
 */
import { sdCappedCylinder } from '@typegpu/sdf';
import { d } from 'typegpu';
import { releases } from '../../components/studio/content.ts';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick } from '../gpu/kit.ts';

/** Columns' half span along x, radius, rounding, the height of every column and of the newest. */
const HALF = 0.78;
const R = 0.03;
const ROUND = 0.012;
const LEVEL = 0.6;
const HIGH = 0.7;
const PLINTH: [number, number, number] = [1.8, 0.16, 0.3];

/**
 * Place along the row, 0 (oldest) to 1 (newest): mostly the release date, partly the release's
 * rank, so releases on the same day stand side by side instead of inside one another.
 */
const DATE_WEIGHT = 0.62;
const days = releases.map((r) => Date.parse(r.iso) / 86_400_000).reverse(); // oldest first
const first = days[0];
const last = days[days.length - 1];
const n = days.length - 1;
const at = days.map((t, i) => DATE_WEIGHT * ((t - first) / (last - first)) + (1 - DATE_WEIGHT) * (i / n));

/** Per column, oldest first: x (the newest on the left), half height (on the plinth top). */
const X = at.map((f) => (1 - f * 2) * HALF);
const H = at.map((_, i) => (i === at.length - 1 ? HIGH : LEVEL) / 2);

export const info: SculptureInfo = {
  id: 'shipped',
  // Holds the columns' far top corners: hypot(0.82, 0.38) = 0.9
  radius: 0.92,
  centreY: 0.36,
  plinth: PLINTH,
  neon: 0xb6ff2e,
  // A low eye, close to level, keeps the columns upright at the frame's edges
  view: { pitch: 0.11 },
  frame: { top: HIGH + 0.03, halfWidth: PLINTH[0] / 2, pan: true },
  // A neon strip on the plinth's front lip, just under the top edge
  tube: {
    from: [-PLINTH[0] / 2 + 0.02, -0.016, PLINTH[2] / 2 + 0.007],
    to: [PLINTH[0] / 2 - 0.02, -0.016, PLINTH[2] / 2 + 0.007],
    radius: 0.0055,
    strength: 0.55,
  },
};

/** A slender column of radius r with a softly rounded top and foot, standing on y = 0 at x. The newest, in chrome, is a little stouter so its mirror reads. */
const column = (p: d.v3f, x: number, h: number, r: number) => {
  'use gpu';
  return sdCappedCylinder(p - d.vec3f(x, h, 0), r - ROUND, h - ROUND) - ROUND;
};

export const sdf = (p: d.v3f, _t: number) => {
  'use gpu';
  let s = d.vec2f(column(p, X[0], H[0], R), MATERIALS.glaze);
  s = pick(s, d.vec2f(column(p, X[1], H[1], R), MATERIALS.cobalt));
  s = pick(s, d.vec2f(column(p, X[2], H[2], R), MATERIALS.glaze));
  s = pick(s, d.vec2f(column(p, X[3], H[3], R), MATERIALS.cobalt));
  s = pick(s, d.vec2f(column(p, X[4], H[4], R), MATERIALS.glaze));
  s = pick(s, d.vec2f(column(p, X[5], H[5], R), MATERIALS.cobalt));
  s = pick(s, d.vec2f(column(p, X[6], H[6], R * 1.2), MATERIALS.chrome));
  return s;
};
