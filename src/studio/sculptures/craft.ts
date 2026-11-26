/**
 * Also built: four small pieces on one low shelf, one per craft item in content.ts, left to
 * right. A folded wedge in terracotta (a sheet of clay folded into a tent), an off white glazed
 * tile standing on its edge, turned to the light, a rounded cobalt slab lying low, and a tiny
 * glazed plinth carrying a terracotta sphere. The section's neon hangs as a thin line behind
 * them, a little above the tallest, so every piece gets a coloured rim.
 */
import { opSmoothDifference, sdRoundedBox3d, sdSphere } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, rotY } from '../gpu/kit.ts';

const SHELF: [number, number, number] = [1.44, 0.11, 0.36];
/** The four places along the shelf. */
const SLOT = [-0.525, -0.175, 0.175, 0.525] as const;

/**
 * The wedge: a sheet of clay folded into a ridge. Ridge height (of the sheet's mid surface), half
 * angle from upright, half thickness, half depth, edge rounding. Each leaf is the band around a
 * segment from the ridge down through the shelf (cut flat there), so the distance stays exact
 * (no false penumbra in the soft shadows) and the ridge comes out softly round.
 */
const FOLD = { apex: 0.22, half: 0.5, thick: 0.0085, depth: 0.09, round: 0.003 } as const;
/** The right leaf's mid line, from the ridge to just under the shelf: the vector ridge to foot. */
const FOLD_B = { x: FOLD.apex * 1.08 * Math.tan(FOLD.half), y: -FOLD.apex * 1.08 } as const;

/** The tile: square, on its edge, turned about y. */
const TILE = { half: 0.12, thick: 0.012, round: 0.006, turn: 0.42, rim: 0.022 } as const;

/** The slab: a low, softly rounded cobalt pebble. */
const SLAB = { x: 0.135, y: 0.042, z: 0.094, round: 0.038, turn: -0.18 } as const;

/** The tiny plinth and its sphere. */
const BLOCK = { half: 0.06, high: 0.078, round: 0.005, ball: 0.065 } as const;

export const info: SculptureInfo = {
  id: 'craft',
  // Holds the wedge's base and the tile's turned corners: hypot(0.66, 0.15, 0.14) = 0.69
  radius: 0.72,
  centreY: 0.13,
  plinth: SHELF,
  neon: 0x19e3ff,
  frame: { top: 0.3, halfWidth: SHELF[0] / 2, pan: true },
  tube: {
    from: [-0.64, 0.46, -0.42],
    to: [0.64, 0.46, -0.42],
    radius: 0.007,
  },
};

export const sdf = (p: d.v3f, _t: number) => {
  'use gpu';
  // Folded wedge: one leaf mirrored about x = 0 makes both, cut flat where it meets the shelf
  const w = p - d.vec3f(SLOT[0], 0, 0);
  const pa = d.vec2f(std.abs(w.x), w.y - FOLD.apex);
  const ba = d.vec2f(FOLD_B.x, FOLD_B.y);
  const along = std.saturate(std.dot(pa, ba) / std.dot(ba, ba));
  const across = std.length(pa - ba * along) - FOLD.thick + FOLD.round;
  const e = d.vec2f(across, std.abs(w.z) - FOLD.depth + FOLD.round);
  const sheet = std.length(std.max(e, d.vec2f(0))) + std.min(std.max(e.x, e.y), 0) - FOLD.round;
  const fold = std.max(sheet, -w.y);
  let s = d.vec2f(fold, MATERIALS.clay);

  // Tile on its edge
  const tq = rotY(p - d.vec3f(SLOT[1], TILE.half, 0), TILE.turn);
  // A shallow square well pressed into its face, so it reads as a glazed tile, not a block
  const well = sdRoundedBox3d(tq - d.vec3f(0, 0, TILE.thick), d.vec3f(TILE.half - TILE.rim, TILE.half - TILE.rim, 0.0055), 0.0035);
  const tile = opSmoothDifference(sdRoundedBox3d(tq, d.vec3f(TILE.half, TILE.half, TILE.thick), TILE.round), well, 0.006);
  s = pick(s, d.vec2f(tile, MATERIALS.glaze));

  // Rounded slab lying on the shelf
  const sq = rotY(p - d.vec3f(SLOT[2], SLAB.y, 0), SLAB.turn);
  s = pick(s, d.vec2f(sdRoundedBox3d(sq, d.vec3f(SLAB.x, SLAB.y, SLAB.z), SLAB.round), MATERIALS.cobalt));

  // Tiny plinth and its sphere
  const bq = p - d.vec3f(SLOT[3], 0, 0);
  const block = sdRoundedBox3d(bq - d.vec3f(0, BLOCK.high, 0), d.vec3f(BLOCK.half, BLOCK.high, BLOCK.half), BLOCK.round);
  s = pick(s, d.vec2f(block, MATERIALS.glaze));
  s = pick(s, d.vec2f(sdSphere(bq - d.vec3f(0, BLOCK.high * 2 + BLOCK.ball, 0), BLOCK.ball), MATERIALS.clay));
  return s;
};
