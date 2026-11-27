/**
 * Notebook: the shot has no sculpture. The Notebook's experiments grow in a petri dish that is
 * its own GPU program (src/studio/dish/*), drawn on a canvas inside the 'lab' frame, over this
 * canvas. What the stage contributes is the bench: the empty cyclorama under the dish, lit from
 * above by the section's violet neon as a hidden point light, so the floor around the dish (the
 * frame's corners, outside the round canvas) carries a soft violet pool. The frosted flask that
 * stood here before retired with Culture's dish arriving (ATELIER.md, row "Culture").
 *
 * The distance function returns a constant (nothing to hit): a true lower bound for a field with
 * no surface, so the march leaves the bounding sphere in one step.
 */
import { d } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';

export const info: SculptureInfo = {
  id: 'lab',
  centreY: 0.22,
  radius: 0.32,
  plinth: [0, 0, 0],
  neon: 0x9b6bff,
  view: { pitch: 0.14 },
  // The violet neon as a point light above the dish's centre, a little behind it: no tube is
  // drawn (the dish canvas would cover it), only its light on the bench
  tube: { from: [0, 0.6, -0.08], to: [0, 0.6, -0.08], visible: false, strength: 1.3 },
  frame: { top: 0.5, halfWidth: 0.45 },
};

export const sdf = (_p: d.v3f, _t: number) => {
  'use gpu';
  return d.vec2f(d.f32(1), MATERIALS.frosted);
};
