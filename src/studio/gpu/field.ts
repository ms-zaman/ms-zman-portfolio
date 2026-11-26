/**
 * The studio's distance field.
 *
 * - `field(p, slack)`: plinths, sculptures and tubes of the active slots (view.lo..view.hi), as
 *   (distance, material). One loop over those two or three slots reads each slot's geometry from
 *   the slot table and calls its sculpture through `sculpt`, a flat, unrolled dispatch over the
 *   distinct distance functions in the lineup. Keeping the field this small matters: every use
 *   (march, normal, shadow, occlusion) inlines it, and a chain of one function per slot more
 *   than doubled the frame time on an M2 in testing. A sculpture is evaluated only when the
 *   point is within `slack` of its bounding sphere.
 * - `cycDistance(p)` and `cycHit(ro, rd)`: the cyclorama, as a distance and as an exact ray hit
 *   (floor plane, back wall plane and the quarter cylinder between them), so primary rays never
 *   march the empty studio.
 * - `reachSpan(ro, rd, grow)`: the ray interval inside any active slot's reach sphere (shadows).
 * - `marchSpan(ro, rd)`: the tighter interval a ray must march: any active plinth's box or
 *   sculpture's bounding sphere.
 * - `tubeHit(ro, rd)`: the exact ray distance to the nearest visible tube, or -1.
 */
import { sdRoundedBox3d } from '@typegpu/sdf';
import { d, std, tgpu, type TgpuUniform } from 'typegpu';
import type { Sculpture, SculptureSdf } from '../registry.ts';
import { pick } from './kit.ts';
import { place, type Placed } from './layout.ts';
import { CYC, MAT, Slot, View } from './schema.ts';

/**
 * Outside its bounding sphere by more than `slack`, a sculpture answers with the sphere's
 * distance. Rays pass a small slack (they only need a safe step); shadows and occlusion pass a
 * wide one, since their penumbra reads distances well away from the surface; occlusion, whose
 * taps reach 0.31 m, passes `near`. The tubes are not in the field at all: rays meet them
 * exactly (`tubeHit`), and as lights they cast no shadow.
 */
export const SLACK = { ray: 0.04, near: 0.35, soft: 0.8 } as const;
const PLINTH_ROUND = 0.014;

export function createField(
  view: TgpuUniform<typeof View>,
  slots: TgpuUniform<d.WgslArray<typeof Slot>>,
  lineup: readonly Sculpture[],
) {
  const placed: Placed[] = lineup.map((s, k) => place(k, s.info));
  /** Each distinct distance function once; a slot refers to it by index (Slot.misc.y). */
  const sdfs: SculptureSdf[] = [];
  const kinds = lineup.map((s) => {
    let j = sdfs.indexOf(s.sdf);
    if (j < 0) j = sdfs.push(s.sdf) - 1;
    return j;
  });
  const KINDS = std.range(sdfs.length);

  /** Sculpture `kind` at local point `p`. */
  const sculpt = (kind: number, p: d.v3f, t: number) => {
    'use gpu';
    let res = d.vec2f(1e4, -1);
    for (const j of tgpu.unroll(KINDS)) {
      if (kind === j) {
        res = sdfs[j](p, t);
      }
    }
    return res;
  };

  const field = (p: d.v3f, slack: number) => {
    'use gpu';
    let best = d.vec2f(1e4, -1);
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const q = p - d.vec3f(slots.$[k].misc.z, 0, 0);
      const plinth = slots.$[k].plinth;
      if (plinth.w > 0.001) {
        best = pick(best, d.vec2f(sdRoundedBox3d(q - d.vec3f(0, plinth.y, 0), plinth.xyz, PLINTH_ROUND), MAT.plinth));
      }
      const sphere = slots.$[k].bound;
      const bound = std.length(p - sphere.xyz) - sphere.w;
      if (bound < best.x) {
        if (bound > slack) {
          best = d.vec2f(bound, MAT.cyc);
        } else {
          const local = q - d.vec3f(0, plinth.w, 0);
          const angle = slots.$[k].misc.x;
          const c = std.cos(angle);
          const s = std.sin(angle);
          const turned = d.vec3f(c * local.x + s * local.z, local.y, c * local.z - s * local.x);
          best = pick(best, sculpt(d.i32(slots.$[k].misc.y), turned, view.$.time));
        }
      }
    }
    return best;
  };

  /** Distance from the cyclorama (positive in the studio's air). */
  const cycDistance = (p: d.v3f) => {
    'use gpu';
    const q = d.vec2f(p.y, p.z + CYC.wall);
    if (q.x < CYC.fillet && q.y < CYC.fillet) {
      return CYC.fillet - std.length(q - CYC.fillet);
    }
    return std.min(q.x, q.y);
  };

  /** Ray distance to the cyclorama, or 1e9 for a ray into the open front of the studio. */
  const cycHit = (ro: d.v3f, rd: d.v3f) => {
    'use gpu';
    let t = d.f32(1e9);
    const zw = ro.z + CYC.wall;
    if (rd.y < 0) {
      const tf = -ro.y / rd.y;
      if (zw + rd.z * tf >= CYC.fillet) {
        t = std.min(t, tf);
      }
    }
    if (rd.z < 0) {
      const tw = -zw / rd.z;
      if (ro.y + rd.y * tw >= CYC.fillet) {
        t = std.min(t, tw);
      }
    }
    const o = d.vec2f(ro.y - CYC.fillet, zw - CYC.fillet);
    const dir = d.vec2f(rd.y, rd.z);
    const a = std.dot(dir, dir);
    const b = std.dot(o, dir);
    const c = std.dot(o, o) - CYC.fillet * CYC.fillet;
    const h = b * b - a * c;
    if (h > 0 && a > 1e-8) {
      const tc = (-b + std.sqrt(h)) / a;
      const at = o + dir * tc;
      if (at.x < 0 && at.y < 0 && tc > 0) {
        t = std.min(t, tc);
      }
    }
    return t;
  };

  /** The cyclorama's normal at a point on it. */
  const cycNormal = (p: d.v3f) => {
    'use gpu';
    const q = d.vec2f(p.y, p.z + CYC.wall);
    if (q.x < CYC.fillet && q.y < CYC.fillet) {
      const n = (d.vec2f(CYC.fillet) - q) / CYC.fillet;
      return std.normalize(d.vec3f(0, n.x, n.y));
    }
    return std.select(d.vec3f(0, 0, 1), d.vec3f(0, 1, 0), q.x < q.y);
  };

  /** The interval (near, far) of the ray inside any active slot's reach, inflated by `grow`; near > far when it misses all. */
  const reachSpan = (ro: d.v3f, rd: d.v3f, grow: number) => {
    'use gpu';
    let near = d.f32(1e9);
    let far = d.f32(-1e9);
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const s = slots.$[k].reach;
      const oc = ro - s.xyz;
      const b = std.dot(oc, rd);
      const r = s.w + grow;
      const h = b * b - (std.dot(oc, oc) - r * r);
      if (h > 0) {
        const root = std.sqrt(h);
        near = std.min(near, -b - root);
        far = std.max(far, -b + root);
      }
    }
    return d.vec2f(std.max(near, 0), far);
  };

  /** The interval (near, far) a ray must march: inside an active plinth's box or sculpture's bound. */
  const marchSpan = (ro: d.v3f, rd: d.v3f) => {
    'use gpu';
    let near = d.f32(1e9);
    let far = d.f32(-1e9);
    const inv = 1 / std.select(rd, d.vec3f(1e-6), std.lt(std.abs(rd), d.vec3f(1e-6)));
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const plinth = slots.$[k].plinth;
      if (plinth.w > 0.001) {
        const centre = d.vec3f(slots.$[k].misc.z, plinth.y, 0);
        const a = (centre - plinth.xyz - 0.02 - ro) * inv;
        const b = (centre + plinth.xyz + 0.02 - ro) * inv;
        const lo = std.min(a, b);
        const hi = std.max(a, b);
        const enter = std.max(std.max(lo.x, lo.y), lo.z);
        const exit = std.min(std.min(hi.x, hi.y), hi.z);
        if (enter < exit && exit > 0) {
          near = std.min(near, enter);
          far = std.max(far, exit);
        }
      }
      const s = slots.$[k].bound;
      const oc = ro - s.xyz;
      const b = std.dot(oc, rd);
      const r = s.w + SLACK.ray * 2;
      const h = b * b - (std.dot(oc, oc) - r * r);
      if (h > 0) {
        const root = std.sqrt(h);
        near = std.min(near, -b - root);
        far = std.max(far, -b + root);
      }
    }
    return d.vec2f(std.max(near, 0), far);
  };

  /** Ray distance to the nearest visible tube (a capsule, met exactly), or 1e9. */
  const tubeHit = (ro: d.v3f, rd: d.v3f) => {
    'use gpu';
    let best = d.f32(1e9);
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const ra = slots.$[k].tubeA.w;
      if (ra > 0) {
        const pa = slots.$[k].tubeA.xyz;
        const ba = slots.$[k].tubeB.xyz - pa;
        const oa = ro - pa;
        const baba = std.dot(ba, ba);
        const bard = std.dot(ba, rd);
        const baoa = std.dot(ba, oa);
        const a = baba - bard * bard;
        const b = baba * std.dot(rd, oa) - baoa * bard;
        const c = baba * std.dot(oa, oa) - baoa * baoa - ra * ra * baba;
        const h = b * b - a * c;
        if (h >= 0 && a > 1e-8) {
          let t = (-b - std.sqrt(h)) / a;
          const y = baoa + t * bard;
          if (y <= 0 || y >= baba) {
            // The rounded ends
            const oc = std.select(ro - slots.$[k].tubeB.xyz, oa, y <= 0);
            const bb = std.dot(rd, oc);
            const cc = std.dot(oc, oc) - ra * ra;
            const hh = bb * bb - cc;
            t = std.select(d.f32(-1), -bb - std.sqrt(std.max(hh, 0)), hh > 0);
          }
          if (t > 0) {
            best = std.min(best, t);
          }
        }
      }
    }
    return best;
  };

  return { placed, kinds, field, cycDistance, cycHit, cycNormal, reachSpan, marchSpan, tubeHit };
}

export type StudioField = ReturnType<typeof createField>;
