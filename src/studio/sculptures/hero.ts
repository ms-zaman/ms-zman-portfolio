/**
 * Hero: a still life of the four case pieces in miniature, grouped on one wide plinth, so the
 * first shot introduces the works the reader meets in 01 #work. Back row: the SchedulePress dial
 * and the ShopCurator shelf; front row: the WPDeveloper procession and the Hermizon arch. Each
 * miniature is the case's own distance function on a scaled, offset point, with its own idle
 * motion (time offset so they never move in step). A miniature is evaluated only near its own
 * bounding sphere; elsewhere that sphere's distance stands in.
 */
import { d, std } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick } from '../gpu/kit.ts';
import {
  hermizon,
  hermizonSdf,
  schedulepress,
  schedulepressSdf,
  shopcurator,
  shopcuratorSdf,
  wpdeveloper,
  wpdeveloperSdf,
} from './cases.ts';

/** Where each miniature stands on the plinth (x, z), its scale, and its bound in hero space. */
const mini = (info: SculptureInfo, x: number, z: number, s: number) => ({
  at: d.vec3f(x, 0, z),
  s,
  centre: d.vec3f(0, info.centreY * s, 0),
  r: info.radius * s,
});
// Spread so that no miniature hides another from the hero's camera: the back row (dial, shelf)
// stands far enough behind the front row (procession, arch), and the camera looks down steeply
// enough, that each back piece rises clear above the one in front of it.
const DIAL = mini(schedulepress.info, -0.27, -0.28, 0.64);
const SHELF = mini(shopcurator.info, 0.28, -0.28, 0.56);
const ROW = mini(wpdeveloper.info, -0.26, 0.25, 0.54);
const ARCH = mini(hermizon.info, 0.27, 0.25, 0.44);

/** Outside a miniature's bound by more than this, its bound's distance stands in. Wide enough that soft shadows and occlusion never read the stand in near a surface. */
const GATE = 0.15;

export const info: SculptureInfo = {
  id: 'hero',
  // Holds the four miniatures' bounds (the shelf's reaches 0.65 m from this centre)
  radius: 0.68,
  centreY: 0.16,
  plinth: [1.1, 0.16, 0.96],
  neon: 0xff3d9a,
  view: { pitch: 0.48 },
  // The framing box: the dial's top, and a margin either side of the plinth so the plinth and
  // its shadow sit inside the frame
  frame: { top: 0.44, halfWidth: 0.7 },
  // The pink bar hangs low behind the back row, about a plinth's height over the dial
  tube: { from: [-0.4, 0.5, -0.54], to: [0.4, 0.52, -0.54], radius: 0.013 },
};

export const sdf = (p: d.v3f, t: number) => {
  'use gpu';
  let res = d.vec2f(1e4, MATERIALS.plinth);

  const pd = p - DIAL.at;
  const bd = std.length(pd - DIAL.centre) - DIAL.r;
  if (bd > GATE) {
    res = pick(res, d.vec2f(bd, MATERIALS.plinth));
  } else {
    const m = schedulepressSdf(pd / DIAL.s, t + 3);
    res = pick(res, d.vec2f(m.x * DIAL.s, m.y));
  }

  const ps = p - SHELF.at;
  const bs = std.length(ps - SHELF.centre) - SHELF.r;
  if (bs > GATE) {
    res = pick(res, d.vec2f(bs, MATERIALS.plinth));
  } else {
    const m = shopcuratorSdf(ps / SHELF.s, t + 11);
    res = pick(res, d.vec2f(m.x * SHELF.s, m.y));
  }

  const pr = p - ROW.at;
  const br = std.length(pr - ROW.centre) - ROW.r;
  if (br > GATE) {
    res = pick(res, d.vec2f(br, MATERIALS.plinth));
  } else {
    const m = wpdeveloperSdf(pr / ROW.s, t + 5);
    res = pick(res, d.vec2f(m.x * ROW.s, m.y));
  }

  const pa = p - ARCH.at;
  const ba = std.length(pa - ARCH.centre) - ARCH.r;
  if (ba > GATE) {
    res = pick(res, d.vec2f(ba, MATERIALS.plinth));
  } else {
    const m = hermizonSdf(pa / ARCH.s, t);
    res = pick(res, d.vec2f(m.x * ARCH.s, m.y));
  }
  return res;
};
