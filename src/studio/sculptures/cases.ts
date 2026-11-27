/**
 * The four case sculptures of 01 #work, one module so the hero can borrow them in miniature.
 *
 *   hermizon      a cobalt glazed ribbon sweeping up like the curve of a heel and dropping
 *                 down, six clay beads resting under the arch (one per plugin).
 *   shopcurator   22 small rounded blocks in off white glaze, three in cobalt, stacked as a
 *                 stepped shelf; the 22nd floats a breath above the tallest column.
 *   schedulepress a dial standing upright in a black foot: a chrome bezel around a glazed off
 *                 white face, 20 ticks, a cobalt hand turning slowly.
 *   wpdeveloper   five thin slabs in a slow procession through a chrome gate, frosted before it
 *                 and cobalt glazed after it; each slab rises from the plinth and sinks again at the end.
 *
 * Every piece keeps its composition facing the camera (a static three quarter turn plus a slow
 * sway) instead of using the engine's full turntable, so the shot stays composed.
 */
import { sdCapsule, sdRoundedBox3d, sdSphere, sdTorus } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, rotY } from '../gpu/kit.ts';

/* ------------------------------------------------------------------ helpers */

/**
 * Unsigned distance from `q` to a circular arc around `c` of radius `r`, whose middle points
 * along the unit vector `mid` and which spans `half` radians to each side (`sc` = sin, cos of
 * `half`). `rot` = (cos, sin) of the turn that maps `mid` to +y.
 */
const arc = (q: d.v2f, c: d.v2f, r: number, rot: d.v2f, sc: d.v2f) => {
  'use gpu';
  const v = q - c;
  const l = d.vec2f(std.abs(rot.x * v.x - rot.y * v.y), rot.y * v.x + rot.x * v.y);
  return std.select(std.abs(std.length(l) - r), std.length(l - sc * r), sc.y * l.x > sc.x * l.y);
};

interface ArcConst { c: [number, number]; r: number; rot: [number, number]; sc: [number, number] }
/** An arc's constants from its centre, radius, middle direction (radians from +x) and half span. */
const arcConst = (c: [number, number], r: number, mid: number, half: number): ArcConst => {
  const phi = Math.PI / 2 - mid;
  return { c, r, rot: [Math.cos(phi), Math.sin(phi)], sc: [Math.sin(half), Math.cos(half)] };
};

/* ================================================================ HERMIZON */

/*
 * The curve, drawn in the xy plane from the toe (left) to the heel (right): a concave arc
 * leaving the plinth tangentially, a long convex sweep up to the crown, a tight turn a little
 * past vertical, and a straight drop to the plinth leaning back toward the toe, the way a heel
 * does. All joins are tangent. The ribbon is that curve given a
 * thickness (T) and a width along z (W).
 */
const H = (() => {
  const T = 0.021; // half thickness
  const W = 0.094; // half width
  const rC = 0.3;
  const th = (66 * Math.PI) / 180;
  const RA = 0.6;
  const RB = 0.11;
  const lean = (9 * Math.PI) / 180; // the heel's lean back toward the toe
  const lift = T; // rests on the plinth
  const p1: [number, number] = [rC * Math.sin(th), lift + rC - rC * Math.cos(th)];
  const cA: [number, number] = [p1[0] + RA * Math.sin(th), p1[1] - RA * Math.cos(th)];
  const crown = cA[1] + RA;
  const cB: [number, number] = [cA[0], crown - RB];
  const top: [number, number] = [cB[0] + RB * Math.cos(lean), cB[1] - RB * Math.sin(lean)];
  const foot: [number, number] = [top[0] - top[1] * Math.tan(lean), 0];
  const x0 = top[0] / 2; // centre the piece on the plinth
  const sh = (c: [number, number]): [number, number] => [c[0] - x0, c[1]];
  return {
    T, W, crown, x0,
    C: arcConst(sh([0, lift + rC]), rC, -Math.PI / 2 + th / 2, th / 2),
    A: arcConst(sh(cA), RA, Math.PI / 2 + th / 2, th / 2),
    B: arcConst(sh(cB), RB, (Math.PI / 2 - lean) / 2, (Math.PI / 2 + lean) / 2),
    stemA: sh(top),
    stemB: sh(foot),
    beads: { r: 0.03, from: 0.35 - x0, step: 0.088 },
  };
})();
const HC = { c: d.vec2f(...H.C.c), rot: d.vec2f(...H.C.rot), sc: d.vec2f(...H.C.sc) };
const HA = { c: d.vec2f(...H.A.c), rot: d.vec2f(...H.A.rot), sc: d.vec2f(...H.A.sc) };
const HB = { c: d.vec2f(...H.B.c), rot: d.vec2f(...H.B.rot), sc: d.vec2f(...H.B.sc) };
const STEM_A = d.vec2f(...H.stemA);
const STEM_BA = d.vec2f(H.stemB[0] - H.stemA[0], H.stemB[1] - H.stemA[1]);

const hermizonInfo: SculptureInfo = {
  id: 'case-hermizon',
  // Reaches about 0.5 m sideways and 0.6 m up from the plinth top
  radius: 0.6,
  centreY: 0.3,
  plinth: [1.14, 0.22, 0.44],
  neon: 0x19e3ff,
  view: { pitch: 0.12 },
  // A short upright tube at the back left, behind the toe of the curve: a side light, so the
  // ribbon's turned faces and the plinth top pick up the cyan
  tube: { from: [-0.44, 0.05, -0.17], to: [-0.44, 0.56, -0.17], radius: 0.012, strength: 1.15 },
};

export const hermizonSdf = (p: d.v3f, t: number) => {
  'use gpu';
  const q = rotY(p, 0.32 + std.sin(t * 0.3) * 0.28);
  const xy = d.vec2f(q.x, q.y);
  let c = std.min(
    arc(xy, HC.c, H.C.r, HC.rot, HC.sc),
    std.min(arc(xy, HA.c, H.A.r, HA.rot, HA.sc), arc(xy, HB.c, H.B.r, HB.rot, HB.sc)),
  );
  const pa = xy - STEM_A;
  const h = std.clamp(std.dot(pa, STEM_BA) / std.dot(STEM_BA, STEM_BA), 0, 1);
  c = std.min(c, std.length(pa - STEM_BA * h));
  // The ribbon: the curve thickened, extruded along z, its edges eased
  const e = d.vec2f(c - H.T + 0.01, std.abs(q.z) - H.W + 0.01);
  const ribbon = std.min(std.max(e.x, e.y), 0) + std.length(std.max(e, d.vec2f(0))) - 0.01;
  // Six beads in a row under the arch
  const k = std.clamp(std.round((q.x - H.beads.from) / H.beads.step), 0, 5);
  const bead = sdSphere(q - d.vec3f(H.beads.from + k * H.beads.step, H.beads.r, 0), H.beads.r);
  return pick(d.vec2f(ribbon, MATERIALS.cobalt), d.vec2f(bead, MATERIALS.clay));
};

export const hermizon = { info: hermizonInfo, sdf: hermizonSdf };

/* ============================================================= SHOPCURATOR */

/*
 * Two rows of columns, block size S. The back row rises 1, 2, 3, 4, 5 blocks from left to
 * right (the fifth column's top block floats), the front row 1, 1, 2, 3: 15 + 7 = 22 blocks.
 * Cobalt: the floating block, the middle of the back row's third column, the front row's second.
 */
const S = 0.118;
const GAP = 0.018;
const HALF = (S - GAP) / 2;
const ROUND = 0.022;
const SX0 = -2 * S; // x of the first column's centre
const SZ = S * 0.5 + 0.004; // half the distance between the rows

/** The nearest block of one column of `h` blocks standing at x = cx; returns (distance, block index). */
const shopColumn = (q: d.v3f, cx: number, h: number) => {
  'use gpu';
  const j = std.clamp(std.round((q.y - S * 0.5) / S), 0, h - 1);
  const dist = sdRoundedBox3d(q - d.vec3f(cx, S * 0.5 + j * S, 0), d.vec3f(HALF), ROUND);
  return d.vec2f(dist, j);
};

const shopcuratorInfo: SculptureInfo = {
  id: 'case-shopcurator',
  radius: 0.46,
  centreY: 0.31,
  plinth: [0.8, 0.28, 0.64],
  neon: 0xb6ff2e,
  view: { pitch: 0.16 },
};

export const shopcuratorSdf = (p: d.v3f, t: number) => {
  'use gpu';
  const q = rotY(p, -0.52 + std.sin(t * 0.26) * 0.2);
  // Every column is measured (nine cheap boxes). Measuring only the two either side of the point
  // overestimated the distance beside a taller column two steps away, and the march, occlusion
  // and shadows read that as dark scratches on the faces.
  const qb = q + d.vec3f(0, 0, SZ);
  const qf = q - d.vec3f(0, 0, SZ);
  // Back row: 1, 2, 3, 4, 4 blocks (the fifth column's top block floats, below)
  const b0 = shopColumn(qb, SX0, d.f32(1));
  const b1 = shopColumn(qb, SX0 + S, d.f32(2));
  const b2 = shopColumn(qb, SX0 + 2 * S, d.f32(3));
  const b3 = shopColumn(qb, SX0 + 3 * S, d.f32(4));
  const b4 = shopColumn(qb, SX0 + 4 * S, d.f32(4));
  // Front row: 1, 1, 2, 3 blocks
  const f0 = shopColumn(qf, SX0, d.f32(1));
  const f1 = shopColumn(qf, SX0 + S, d.f32(1));
  const f2 = shopColumn(qf, SX0 + 2 * S, d.f32(2));
  const f3 = shopColumn(qf, SX0 + 3 * S, d.f32(3));
  // The 22nd block, a breath above the tallest column
  const lift = 0.009 + 0.008 * std.sin(t * 0.8);
  const top = sdRoundedBox3d(qb - d.vec3f(SX0 + 4 * S, S * 4.5 + lift, 0), d.vec3f(HALF), ROUND);

  // Materials: cobalt for the chosen few (the middle of the back row's third column, the front
  // row's second column, the floating block)
  const glazed = std.min(std.min(std.min(b0.x, b1.x), std.min(b3.x, b4.x)), std.min(std.min(f0.x, f2.x), f3.x));
  let res = d.vec2f(glazed, MATERIALS.glaze);
  res = pick(res, d.vec2f(b2.x, std.select(MATERIALS.glaze, MATERIALS.cobalt, b2.y === 1)));
  res = pick(res, d.vec2f(f1.x, MATERIALS.cobalt));
  return pick(res, d.vec2f(top, MATERIALS.cobalt));
};

export const shopcurator = { info: shopcuratorInfo, sdf: shopcuratorSdf };

/* =========================================================== SCHEDULEPRESS */

const DIAL = { y: 0.325, r: 0.29, bezel: 0.026, face: 0.012 } as const;
const SECTOR = (Math.PI * 2) / 20;

const schedulepressInfo: SculptureInfo = {
  id: 'case-schedulepress',
  radius: 0.37,
  centreY: 0.33,
  plinth: [0.62, 0.32, 0.46],
  neon: 0xffad1f,
  view: { pitch: 0.08 },
  // A backbar: a tube lying along the back of the plinth top, behind the dial's foot, so the
  // amber washes up the plinth top and the back of the dial and shows in the chrome bezel
  tube: { from: [-0.25, 0.014, -0.204], to: [0.25, 0.014, -0.204], radius: 0.011, strength: 1.2 },
};

export const schedulepressSdf = (p: d.v3f, t: number) => {
  'use gpu';
  const q = rotY(p, 0.36 + std.sin(t * 0.22) * 0.26);
  const c = q - d.vec3f(0, DIAL.y, 0);
  const z = std.abs(c.z); // both faces alike
  // The dial: a chrome bezel ring and the recessed face it holds. The face is glazed ceramic, not
  // a mirror: a chrome face reflected the open front of the studio as a hard edged dark band
  let res = d.vec2f(sdTorus(d.vec3f(c.x, c.z, c.y), DIAL.r - DIAL.bezel, DIAL.bezel), MATERIALS.chrome);
  const faceE = d.vec2f(std.length(d.vec2f(c.x, c.y)) - (DIAL.r - DIAL.bezel), z - DIAL.face);
  const face = std.min(std.max(faceE.x, faceE.y), 0) + std.length(std.max(faceE, d.vec2f(0)));
  res = pick(res, d.vec2f(face, MATERIALS.glaze));
  // Twenty ticks, every fifth longer
  const a = std.atan2(c.x, c.y);
  const k = std.round(a / SECTOR);
  const ang = k * SECTOR;
  const ca = std.cos(ang);
  const sa = std.sin(ang);
  const tq = d.vec2f(ca * c.x - sa * c.y, sa * c.x + ca * c.y);
  const long = std.abs(k - 5 * std.round(k / 5)) < 0.5;
  const len = std.select(0.017, 0.03, long);
  const tick = sdRoundedBox3d(
    d.vec3f(tq.x, tq.y - (0.226 - len), z - DIAL.face),
    d.vec3f(std.select(0.0055, 0.0075, long), len, 0.006),
    0.003,
  );
  res = pick(res, d.vec2f(tick, MATERIALS.ink));
  // The hand, turning slowly clockwise, and its hub
  const ha = t * 0.32;
  const tip = d.vec3f(std.sin(ha), std.cos(ha), 0);
  const hz = d.vec3f(c.x, c.y, z - DIAL.face - 0.016);
  const hand = sdCapsule(hz, tip * -0.035, tip * 0.19, 0.0085);
  const hub = sdSphere(hz, 0.021);
  res = pick(res, d.vec2f(std.min(hand, hub), MATERIALS.cobalt));
  // The black foot the dial stands in
  const foot = sdRoundedBox3d(q - d.vec3f(0, 0.03, 0), d.vec3f(0.12, 0.03, 0.066), 0.014);
  return pick(res, d.vec2f(foot, MATERIALS.ink));
};

export const schedulepress = { info: schedulepressInfo, sdf: schedulepressSdf };

/* ============================================================ WPDEVELOPER */

const SLAB = { half: d.vec3f(0.011, 0.19, 0.118), step: 0.13, speed: 0.022 } as const;
const ROW = SLAB.step * 2.5 + 0.03; // the row runs from -ROW to +ROW: five slabs standing, one on its way
const GATE = { h: 0.5, z: 0.156, bar: 0.017 } as const;
/** The slots: thin ink plates flush on the plinth top where the row begins and ends. */
const SLOT = { x: ROW - 0.03, half: d.vec3f(0.036, 0.0025, SLAB.half.z + 0.014), rise: 0.06 } as const;

const wpdeveloperInfo: SculptureInfo = {
  id: 'case-wpdeveloper',
  // The row's ends reach 0.43 m from this centre; the gate's top 0.33 m
  radius: 0.44,
  centreY: 0.21,
  plinth: [0.8, 0.3, 0.68],
  neon: 0x9b6bff,
  view: { pitch: 0.12 },
  // An upright tube at the back right, where the glazed slabs leave the gate: the violet falls on
  // their turned faces and on the plinth top
  tube: { from: [0.37, 0.04, -0.27], to: [0.37, 0.52, -0.27], radius: 0.012, strength: 1.15 },
};

/** One slab of the procession, centred at x = cx: it rises out of its slot as it enters and sinks back as it leaves; below the plinth top it is cut away. */
const procession = (q: d.v3f, cx: number) => {
  'use gpu';
  const grow = std.smoothstep(0, SLOT.rise, ROW - std.abs(cx));
  const sy = SLAB.half.y - (1 - grow) * (SLAB.half.y * 2 + 0.01);
  return std.max(sdRoundedBox3d(q - d.vec3f(cx, sy, 0), SLAB.half, 0.008), -q.y - 0.004);
};

export const wpdeveloperSdf = (p: d.v3f, t: number) => {
  'use gpu';
  const q = rotY(p, 0.5 + std.sin(t * 0.2) * 0.1);
  // The procession: slab centres at k * step + shift, inside -ROW..ROW (at t = 0 the middle slab
  // is just inside the gate, three frosted, two glazed). The two slabs
  // either side of the point are measured (the nearest alone may be one that has sunk away).
  const shift = std.fract(t * SLAB.speed / SLAB.step + 0.77) * SLAB.step;
  const k = std.clamp(std.floor((q.x - shift) / SLAB.step), -3, 1);
  const slab = std.min(procession(q, k * SLAB.step + shift), procession(q, (k + 1) * SLAB.step + shift));
  // The two slots in the plinth top the slabs rise out of and sink into
  const slot = sdRoundedBox3d(d.vec3f(std.abs(q.x) - SLOT.x, q.y, q.z), SLOT.half, 0.002);
  const mat = std.select(MATERIALS.frosted, MATERIALS.cobalt, q.x > 0);
  // The gate: two posts (mirrored in z) and a lintel
  const posts = sdRoundedBox3d(
    d.vec3f(q.x, q.y - GATE.h * 0.5, std.abs(q.z) - GATE.z),
    d.vec3f(GATE.bar, GATE.h * 0.5, GATE.bar),
    0.008,
  );
  const lintel = sdRoundedBox3d(
    q - d.vec3f(0, GATE.h - GATE.bar, 0),
    d.vec3f(GATE.bar, GATE.bar, GATE.z + GATE.bar),
    0.008,
  );
  const gate = std.min(posts, lintel);
  return pick(pick(d.vec2f(slab, mat), d.vec2f(gate, MATERIALS.chrome)), d.vec2f(slot, MATERIALS.ink));
};

export const wpdeveloper = { info: wpdeveloperInfo, sdf: wpdeveloperSdf };
