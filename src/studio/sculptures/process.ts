/**
 * Process: four steps, a gate. Four arches stand one behind another on a long, low plinth that
 * runs away from the camera at an angle, so they read left to right and recede a little, like a
 * colonnade in an architect's model. The first three are off white glaze slabs with a round
 * headed opening; the fourth, "Release behind a gate", is only a line of neon in the same
 * outline: the gate, and the shot's light. A small cobalt ball rolls slowly along the plinth,
 * through every opening and out through the gate, then back again.
 *
 * Local space here: the plinth is part of the sculpture (info.plinth is [0,0,0]) so that it can
 * turn with the row; y = 0 is the floor.
 */
import { sdRoundedBox3d, sdSphere } from '@typegpu/sdf';
import { d, std } from 'typegpu';
import { steps } from '../../components/studio/content.ts';
import { MATERIALS, type SculptureInfo } from '../contract.ts';
import { pick, rotY } from '../gpu/kit.ts';

/** The row's angle away from the picture plane, radians: step 1 nearest, the gate farthest. */
const TURN = 0.55;
/** The row stands this far back from the slot's centre, so its near end does not loom at the lens. */
const BACK = 0.4;
/** Arch spacing along the row, and each arch's place on it. */
const GAP = 0.5;
const U = steps.map((_, i) => (i - (steps.length - 1) / 2) * GAP);

/** The plinth: centre and half length along the row (longer past the gate), half width, height, rounding. */
const PL = { mid: 0.065, half: 0.915, side: 0.21, h: 0.2, round: 0.014 } as const;

/** A glaze arch: half width, height, thickness, opening half width and spring height, rounding. */
const ARCH = { half: 0.15, h: 0.5, thick: 0.065, open: 0.088, spring: 0.25, round: 0.012 } as const;
/** The neon gate: the arch's outline as a tube. */
const GATE = { r: 0.0125, half: ARCH.half - 0.016, spring: ARCH.h - ARCH.half } as const;

/** The ball and its slow back and forth along the row (seconds for one way). */
const BALL = 0.048;
const TRAVEL = { from: -0.8, to: 0.9, oneWay: 21 } as const;

/** Where the gate stands in local space (the row turned by TURN). */
const GATE_X = U[3] * Math.cos(TURN);
const GATE_Z = -U[3] * Math.sin(TURN) - BACK;

export const info: SculptureInfo = {
  id: 'process',
  // Holds the plinth's corners, the row being turned and set back: 1.33 at most
  radius: 1.36,
  centreY: 0.26,
  plinth: [0, 0, 0],
  neon: 0x19e3ff,
  view: { pitch: 0.11 },
  frame: { top: 0.78, halfWidth: 1.12, pan: true },
  // The gate is the light: a hidden line light standing inside the neon outline
  tube: {
    from: [GATE_X, PL.h + 0.06, GATE_Z],
    to: [GATE_X, PL.h + GATE.spring + 0.04, GATE_Z],
    visible: false,
    strength: 1.25,
  },
};

/** A glaze arch centred at a (its plane is y z, its thickness along x), standing on y = 0. */
const arch = (a: d.v3f) => {
  'use gpu';
  const k = ARCH.round;
  const outer = std.length(d.vec2f(a.z, std.max(a.y - (ARCH.h - ARCH.half), 0))) - ARCH.half;
  const hole = std.length(d.vec2f(a.z, std.max(a.y - ARCH.spring, 0))) - ARCH.open;
  const face = std.max(std.max(outer, -hole), -a.y);
  const e = d.vec2f(face + k, std.abs(a.x) - (ARCH.thick / 2 - k));
  return std.min(std.max(e.x, e.y), 0) + std.length(std.max(e, d.vec2f(0))) - k;
};

/** The gate: a round headed outline of neon tube standing on y = 0. */
const gate = (a: d.v3f) => {
  'use gpu';
  const line = std.length(d.vec2f(a.z, std.max(a.y - GATE.spring, 0))) - GATE.half;
  return std.length(d.vec3f(line, std.min(a.y - GATE.r, 0), a.x)) - GATE.r;
};

export const sdf = (p: d.v3f, t: number) => {
  'use gpu';
  // Row space: x along the row, z across it
  const q = rotY(p + d.vec3f(0, 0, BACK), -TURN);
  const base = d.vec2f(
    sdRoundedBox3d(q - d.vec3f(PL.mid, PL.h / 2, 0), d.vec3f(PL.half, PL.h / 2, PL.side), PL.round),
    MATERIALS.plinth,
  );
  const top = q - d.vec3f(0, PL.h, 0);
  const a0 = arch(top - d.vec3f(U[0], 0, 0));
  const a1 = arch(top - d.vec3f(U[1], 0, 0));
  const a2 = arch(top - d.vec3f(U[2], 0, 0));
  const arches = d.vec2f(std.min(std.min(a0, a1), a2), MATERIALS.glaze);
  const lit = d.vec2f(gate(top - d.vec3f(U[3], 0, 0)), MATERIALS.neon);
  // Eased back and forth; at t = 0 the ball is between the third arch and the gate
  const s = 0.5 - 0.5 * std.cos((t * Math.PI) / TRAVEL.oneWay + (2 * Math.PI) / 3);
  const u = std.mix(TRAVEL.from, TRAVEL.to, s);
  const ball = d.vec2f(sdSphere(top - d.vec3f(u, BALL, 0), BALL), MATERIALS.cobalt);
  return pick(pick(base, arches), pick(lit, ball));
};
