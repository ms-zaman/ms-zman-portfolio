/**
 * Light and materials. The studio is lit like a product photograph:
 *
 * - a big softbox KEY up and to the left of the camera (soft shadows from an SDF shadow march
 *   with a wide penumbra), seen as a bright rectangle in every glossy reflection;
 * - a thin RIM strip behind and to the right, which draws the edge of chrome and glaze;
 * - studio bounce from the grey cyclorama (ambient, with 5 tap ambient occlusion), darker toward
 *   the open front of the studio;
 * - each slot's neon tube, a line light that tints what is near it in the shot's colour.
 *
 * The cyclorama itself is lit on its own, the way a photographer floods a cove: it reads as the
 * page's exact grey (STUDIO_LINEAR) and only darkens where a plinth or sculpture shades it, or
 * picks up colour near a tube. That is what lets the canvas melt into the page.
 */
import { randf } from '@typegpu/noise';
import { d, std, type TgpuUniform } from 'typegpu';
import { SLACK, type StudioField } from './field.ts';
import { MAT, STUDIO_LINEAR, Slot, View } from './schema.ts';

/** Ray steps inside the active slots' reach, and soft shadow steps. */
const STEPS = 110;
const SHADOW_STEPS = 32;
const COVE_STEPS = 48;
/** lightAt's phases, and a loop long enough for all of them. */
const NORMAL = 0;
const OCCLUSION_BEGIN = 1;
const OCCLUSION = 2;
const SHADOW_BEGIN = 3;
const SHADOW = 4;
const LIGHT_LOOP = 4 + 5 + SHADOW_STEPS + 3;

const STUDIO = d.vec3f(...STUDIO_LINEAR);
/** The key light's colour and strength (slightly warm), the softbox's radiance in reflections. */
const KEY = d.vec3f(2.25, 2.194, 2.115);
const KEY_BOX = 7.5;
/** The rim strip: a tall thin light behind and to the right. */
const RIM_DIR = d.vec3f(0.62, 0.34, -0.71);
const RIM_BOX = 4;
/**
 * The open front of the studio and its ceiling, in reflections: the same pale room (a flat at the
 * front, a white ceiling above), a little darker toward the horizon so chrome keeps some contrast,
 * never a black void.
 */
const OPEN_LOW = 0.56;
const OPEN_HIGH = 1.04;
/** Soft shadow sharpness (lower is softer) and how deep a cast shadow goes on the cove. */
const PENUMBRA = 2.8;
const CYC_SHADOW = 0.46;
/** Tube light: spill strength and falloff. */
const SPILL = 0.42;
const SPILL_FALLOFF = 3.2;

const PLASTER = d.vec3f(0.79, 0.775, 0.74);
const CLAY = d.vec3f(0.5, 0.13, 0.055);
const COBALT = d.vec3f(0.008, 0.024, 0.4);
const GLAZE = d.vec3f(0.8, 0.775, 0.715);
const FROST = d.vec3f(0.86, 0.9, 0.93);
const INK = d.vec3f(0.017, 0.018, 0.022);
const CHROME = d.vec3f(0.9, 0.91, 0.93);
/** How much of what lies behind a `glass` shell shows through it face on. */
const GLASS_CLEAR = 0.86;
/** How much of the key light a `glass` shell lets through to what it shades. */
const GLASS_SHADOW = 0.55;
/** How much of the key light a `ghost` (a particle cloud's shadow proxy, MAT.ghost) lets through. */
const GHOST_SHADOW = 0.62;

export function createShading(
  view: TgpuUniform<typeof View>,
  slots: TgpuUniform<d.WgslArray<typeof Slot>>,
  F: StudioField,
) {
  const { field, cycDistance, cycHit, cycNormal, reachSpan, marchSpan, tubeHit } = F;


  /** True when `p` is within `grow` of an active slot's reach. */
  const nearSlot = (p: d.v3f, grow: number) => {
    'use gpu';
    let near = false;
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const s = slots.$[k].reach;
      if (std.length(p - s.xyz) < s.w + grow) {
        near = true;
      }
    }
    return near;
  };

  /** Neon light from every active tube reaching `p` with normal `n` (already coloured). */
  const tubeLight = (p: d.v3f, n: d.v3f) => {
    'use gpu';
    let sum = d.f32(0);
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const a = slots.$[k].tubeA.xyz;
      const ab = slots.$[k].tubeB.xyz - a;
      const u = std.saturate(std.dot(p - a, ab) / std.max(std.dot(ab, ab), 1e-6));
      const v = a + ab * u - p;
      const dist2 = std.dot(v, v);
      const facing = std.saturate(std.dot(n, v * std.inverseSqrt(std.max(dist2, 1e-6))) * 0.85 + 0.15);
      // Falls to exactly nothing 2.4 m out, so the far cove stays the page's grey
      const window = std.saturate(1 - dist2 / 5.8);
      sum += (slots.$[k].tubeB.w * facing * window * window) / (1 + dist2 * SPILL_FALLOFF);
    }
    return view.$.neon * (sum * SPILL * (1 + view.$.pulse * 0.9));
  };

  /** A softbox as seen along `rd`: a soft edged rectangle facing back along `dir`. */
  const box = (rd: d.v3f, dir: d.v3f, halfU: number, halfV: number) => {
    'use gpu';
    const k = std.dot(rd, dir);
    if (k < 0.2) {
      return d.f32(0);
    }
    const right = std.normalize(std.cross(dir, d.vec3f(0, 1, 0)));
    const up = std.cross(right, dir);
    const u = std.abs(std.dot(rd, right) / k);
    const v = std.abs(std.dot(rd, up) / k);
    return (1 - std.smoothstep(halfU * 0.72, halfU, u)) * (1 - std.smoothstep(halfV * 0.78, halfV, v));
  };

  /** The lights as reflections show them. */
  const lights = (rd: d.v3f) => {
    'use gpu';
    return KEY_BOX * box(rd, view.$.key, 0.34, 0.46) + RIM_BOX * box(rd, RIM_DIR, 0.05, 0.62);
  };

  /** What a reflection sees where it misses the cove: the pale front and ceiling of the room. */
  const openStudio = (rd: d.v3f) => {
    'use gpu';
    const up = std.smoothstep(-0.05, 0.85, rd.y);
    // Behind the camera, low down, a grey flag (the photographer's side of the room): it draws the
    // dark band that makes chrome read as chrome, in mid grey rather than a black hole
    const flag = std.smoothstep(0.25, 0.95, rd.z) * (1 - up) * 0.42;
    // A broad glow round the key, beyond the softbox's own rectangle
    const glow = std.pow(std.max(std.dot(rd, view.$.key), 0), 6) * 0.35;
    return STUDIO * (std.mix(OPEN_LOW, OPEN_HIGH, up) * (1 - flag) + glow);
  };

  /** The studio around a reflection, without the lights: the cove, or the pale open front. */
  const surround = (ro: d.v3f, rd: d.v3f) => {
    'use gpu';
    const t = cycHit(ro, rd);
    if (t > 1e8) {
      return openStudio(rd);
    }
    const p = ro + rd * t;
    // The cove fades a touch with distance, so near walls read and far floor recedes
    return STUDIO * (0.94 - std.min(t * 0.012, 0.25)) + tubeLight(p, cycNormal(p));
  };

  /** Schlick's Fresnel for a reflectance `f0` at normal incidence. */
  const fresnel = (f0: number, cosine: number) => {
    'use gpu';
    const m = 1 - std.saturate(cosine);
    const m2 = m * m;
    return f0 + (1 - f0) * m2 * m2 * m;
  };

  /** The key light a veiling material lets through: glass, or a cloud's ghost. */
  const veilOf = (m: number) => {
    'use gpu';
    return std.select(d.f32(GLASS_SHADOW), d.f32(GHOST_SHADOW), m > MAT.ghost - 0.5);
  };

  /** A lit neon tube: the colour at full saturation, a little past white in its brightest channel. */
  const neonGlow = () => {
    'use gpu';
    const c = view.$.neon;
    const peak = std.max(std.max(c.x, c.y), std.max(c.z, 0.001));
    return (c / peak) * (1.12 * (1 + view.$.pulse * 1.3));
  };

  /**
   * A lit surface: material `m` at `p` with normal `n`, seen along `rd`, given the key light's
   * reach (`shadow`) and the ambient occlusion. The cove is a material too.
   */
  const shadeSurface = (p: d.v3f, n: d.v3f, rd: d.v3f, m: number, shadow: number, ao: number) => {
    'use gpu';
    if (m === MAT.cyc) {
      // Flooded like a photographer's cove: the page grey, darkened only by what shades it
      return STUDIO * (std.mix(1 - CYC_SHADOW, 1, shadow) * std.mix(0.35, 1, ao)) + tubeLight(p, n);
    }
    if (m === MAT.neon) {
      return neonGlow();
    }
    const L = view.$.key;
    const ndl = std.dot(n, L);
    const cosv = std.max(-std.dot(n, rd), 0);
    const r = std.reflect(rd, n);
    // Studio bounce: the grey cove all round, less from the open front
    const amb = STUDIO * (0.5 + 0.22 * n.y) * (1 - 0.3 * std.max(n.z, 0)) * ao;
    const spill = tubeLight(p, n) * ao;
    const key = KEY * (std.max(ndl, 0) * shadow);
    // Glossy surfaces only see the softbox where the key reaches them
    const seen = surround(p, r) * std.mix(0.55, 1, ao) + lights(r) * std.mix(0.12, 1, shadow);

    if (m === MAT.chrome) {
      // Chrome seen in chrome: the studio round it, without a second trace
      return CHROME * seen * fresnel(0.8, cosv);
    }
    if (m === MAT.cobalt || m === MAT.glaze) {
      let albedo = d.vec3f(GLAZE);
      if (m === MAT.cobalt) {
        albedo = d.vec3f(COBALT);
      }
      const f = fresnel(0.045, cosv);
      return albedo * (key + amb + spill) * (1 - f) + seen * f;
    }
    if (m === MAT.clay) {
      // Rough terracotta: light wraps a little, barely any sheen
      const wrap = std.saturate((ndl + 0.3) / 1.3) * shadow;
      const f = fresnel(0.02, cosv) * 0.5;
      return CLAY * (KEY * wrap + amb + spill) * (1 - f) + seen * (f * 0.4);
    }
    if (m === MAT.frosted || m === MAT.glass) {
      // Frosted glass: bright and soft, light wrapping round, the cove glowing through the rim
      const wrap = std.saturate((ndl + 0.55) / 1.55) * std.mix(0.55, 1, shadow);
      const f = fresnel(0.04, cosv);
      const body = FROST * (KEY * wrap * 0.8 + amb * 1.15 + spill * 1.7) + STUDIO * (0.2 + 0.25 * (1 - cosv));
      return body * (1 - f * 0.6) + seen * (f * 0.55);
    }
    if (m === MAT.ink) {
      const f = fresnel(0.04, cosv);
      const satin = std.pow(std.max(std.dot(r, L), 0), 14) * 0.5 * shadow;
      return INK * (key + amb + spill) + (surround(p, r) * ao + KEY * satin) * f;
    }
    // Plaster: matte warm white
    const f = fresnel(0.02, cosv) * 0.35;
    return PLASTER * (key + amb + spill) * (1 - f) + seen * (f * ao);
  };

  /**
   * What reaches a hit: its normal (solid hits; the cove's is exact), ambient occlusion and the
   * key light's share, from ONE field call site in one loop that steps through the phases (four
   * normal taps, five occlusion taps, the soft shadow march). Every call of the field is inlined,
   * and in testing on an M2 a fourth call site in the shader cost four times the frame; this and
   * the march in `trace` are the only two, and should stay that way. Returns (normal, light) and
   * the occlusion through `ao`.
   */
  const lightAt = (p: d.v3f, cycN: d.v3f, solid: boolean, mat: number, ao: d.ref<number>) => {
    'use gpu';
    let n = d.vec3f(cycN);
    let phase = d.i32(NORMAL);
    if (!solid) {
      phase = OCCLUSION_BEGIN;
    }
    let tap = d.i32(0);
    let occ = d.f32(0);
    let w = d.f32(1);
    ao.$ = 1;
    let light = d.f32(1);
    let sp = d.vec3f(0);
    let st = d.f32(0);
    let far = d.f32(0);
    let before = d.f32(1e10);
    const L = d.vec3f(view.$.key);
    for (let i = view.$.zero; i < LIGHT_LOOP; i++) {
      if (phase === OCCLUSION_BEGIN) {
        tap = 0;
        phase = SHADOW_BEGIN;
        // Occlusion on the pieces, and on the floor right round a plinth's foot (its contact shadow)
        if (solid || (p.y < 0.2 && nearSlot(p, 0.3))) {
          phase = OCCLUSION;
        }
        continue;
      }
      if (phase === SHADOW_BEGIN) {
        if (mat === MAT.neon) {
          break;
        }
        sp = p + n * 0.006;
        const span = reachSpan(sp, L, d.f32(0.35));
        if (span.x >= span.y) {
          break;
        }
        st = std.max(span.x, 0.03);
        far = span.y;
        tap = 0;
        phase = SHADOW;
        continue;
      }
      const corner = d.vec3f(d.f32(((tap + 3) >> 1) & 1), d.f32((tap >> 1) & 1), d.f32(tap & 1)) * 2 - 1;
      const height = 0.012 + 0.075 * d.f32(tap);
      let q = p + corner * 0.0007;
      let slack = d.f32(SLACK.ray);
      if (phase === OCCLUSION) {
        q = p + n * height;
        slack = SLACK.near;
      } else if (phase === SHADOW) {
        q = sp + L * st;
        // The cove's shadows are wide and soft: sphere distances do for their outer penumbra
        slack = std.select(d.f32(SLACK.near), d.f32(SLACK.soft), solid);
      }
      const hit = field(q, slack);
      const h = hit.x;
      // Glass (MAT.glass) only veils: it lets most of the key through and barely occludes
      const glassy = hit.y > MAT.glass - 0.5;
      tap += 1;
      if (phase === NORMAL) {
        n += corner * h;
        if (tap === 4) {
          n = std.normalize(n - cycN);
          phase = OCCLUSION_BEGIN;
        }
      } else if (phase === OCCLUSION) {
        let dist = h;
        if (solid) {
          dist = std.min(dist, cycDistance(q));
        }
        occ += (height - dist) * w * std.select(d.f32(1), d.f32(0.2), glassy);
        w *= 0.72;
        if (tap === 5) {
          ao.$ = std.saturate(1 - 2.4 * occ);
          phase = SHADOW_BEGIN;
        }
      } else if (glassy) {
        // Through glass (or a cloud's ghost): a lighter, soft edged shadow, and the shadow ray
        // carries on through it
        const k = std.saturate((PENUMBRA * std.max(h, 0)) / std.max(st, 0.0001));
        const veil = veilOf(hit.y);
        light = std.min(light, veil + (1 - veil) * k);
        before = 1e10;
        st += std.clamp(std.abs(h), 0.01, 0.3);
        if (st > far || tap >= SHADOW_STEPS) {
          break;
        }
      } else if (hit.y > MAT.cyc - 0.5) {
        // A bounding sphere standing in for a piece far off: a safe step, but no penumbra (its
        // distance is not the piece's, and reading it drew rings into the soft edge)
        before = 1e10;
        st += std.clamp(h, 0.02, 0.3);
        if (st > far || tap >= SHADOW_STEPS) {
          break;
        }
      } else {
        // Quilez's improved soft shadow: estimates the closest pass between two samples, so the
        // penumbra stays smooth instead of banding at each step
        if (h < 0) {
          // Inside a piece: the cove under a plinth, seen by the cove pass through it
          light = 0;
          break;
        }
        // (When the distance grows faster than the estimate allows, keep the plain distance.)
        const y = (h * h) / (2 * before);
        const across = std.select(h, std.sqrt(std.max(h * h - y * y, 0)), y < h);
        light = std.min(light, (PENUMBRA * across) / std.max(st - y, 0.0001));
        before = h;
        st += std.clamp(h, std.select(d.f32(0.04), d.f32(0.02), solid), 0.3);
        if (light < 0.002 || st > far || tap >= SHADOW_STEPS) {
          break;
        }
      }
    }
    const sh = std.saturate(light);
    return d.vec4f(n, sh * sh * (3 - 2 * sh));
  };

  /**
   * The colour seen along a ray (rgb) and how far it went before it first hit something (w). At
   * most two bounces: chrome sends the ray on once, as a mirror. `cove` is the key light's share
   * and the occlusion on the cove at this pixel, from the cove pass.
   */
  const trace = (origin: d.v3f, direction: d.v3f, cove: d.v2f) => {
    'use gpu';
    let ro = d.vec3f(origin);
    let rd = d.vec3f(direction);
    let color = d.vec3f(0);
    let weight = d.vec3f(1);
    let first = d.f32(-1);
    // Set once the camera ray has met glass: it goes on through, veiled, and skips glass after
    let through = false;
    for (let bounce = view.$.zero; bounce < 2; bounce++) {
      const primary = first < 0;
      const mirrored = !primary && !through;
      const tc = cycHit(ro, rd);
      const span = marchSpan(ro, rd);
      let t = tc;
      let mat = d.f32(MAT.cyc);
      let solid = false;
      if (span.x < span.y && span.x < tc) {
        let s = std.max(span.x, std.select(d.f32(0), d.f32(0.004), mirrored));
        const stop = std.min(span.y, tc);
        for (let i = view.$.zero; i < STEPS; i++) {
          const res = field(ro + rd * s, SLACK.ray);
          if (res.y > MAT.ghost - 0.5 && res.x < view.$.pixel * s * 0.55 + 0.0002) {
            // A ghost (a cloud's shadow proxy) is never seen: step through its thin slab in short
            // steps, never further than it is thick, so the march cannot land inside the plinth
            // under it
            s += std.clamp(std.abs(res.x), 0.004, 0.02);
            if (s > stop) {
              break;
            }
            continue;
          }
          if (through && res.y > MAT.glass - 0.5) {
            // Through the glass: step across its wall and the hollow, stopping only for what is inside
            s += std.max(std.abs(res.x), 0.004);
            if (s > stop) {
              break;
            }
            continue;
          }
          if (res.x < view.$.pixel * s * 0.55 + 0.0002) {
            solid = true;
            mat = res.y;
            t = s;
            break;
          }
          s += res.x * 0.92;
          if (s > stop) {
            break;
          }
        }
      }
      // The tube, met exactly: an emitter, so nothing more to light
      const tt = tubeHit(ro, rd);
      if (tt < t) {
        if (primary) {
          first = tt;
        }
        color += weight * neonGlow();
        break;
      }
      if (primary) {
        first = t;
      }
      if (t > 1e8) {
        // Only a mirror sees the open front of the studio, and the softbox in it
        color += weight * (openStudio(rd) + lights(rd));
        break;
      }
      const p = ro + rd * t;
      const m = d.i32(std.round(mat));
      // The cove's light comes from the low resolution cove pass (`coveLight`) for what the
      // camera sees, and is left unshaded in a mirror; the pieces are lit here
      const ao = d.ref(d.f32(1));
      let lit = d.vec4f(cycNormal(p), 1);
      if (solid) {
        lit = lightAt(p, lit.xyz, true, m, ao);
      } else if (!mirrored) {
        // (Seen straight through glass the ray meets the cove where the camera's would: same light)
        lit.w = cove.x;
        ao.$ = cove.y;
      }
      const n = lit.xyz;
      if (m === MAT.glass && primary) {
        // The veil: frosted glass over what lies behind, clearer face on, milkier toward the rim
        const cosv = std.max(-std.dot(n, rd), 0);
        const clear = GLASS_CLEAR * std.smoothstep(0.08, 0.75, cosv);
        color += weight * shadeSurface(p, n, rd, m, lit.w, ao.$) * (1 - clear);
        weight = weight * FROST * clear;
        through = true;
        ro = p + rd * 0.002;
        continue;
      }
      if (m === MAT.chrome && primary) {
        weight = weight * CHROME * fresnel(0.8, std.max(-std.dot(n, rd), 0));
        ro = p + n * 0.004;
        rd = std.reflect(rd, n);
        continue;
      }
      color += weight * shadeSurface(p, n, rd, m, lit.w, ao.$);
      if (mirrored && !solid) {
        color += weight * lights(rd);
      }
      break;
    }
    return d.vec4f(color, first);
  };

  /**
   * The cove pass: the key light's share and the occlusion where the camera's ray meets the
   * cove. Plain loops here (this pipeline holds nothing else).
   */
  const coveLight = (ro: d.v3f, rd: d.v3f) => {
    'use gpu';
    const tc = cycHit(ro, rd);
    if (tc > 1e8) {
      return d.vec2f(1, 1);
    }
    const p = ro + rd * tc;
    const n = cycNormal(p);
    // Contact occlusion on the floor right round a plinth's foot
    let ao = d.f32(1);
    if (p.y < 0.2 && nearSlot(p, 0.3)) {
      let occ = d.f32(0);
      let w = d.f32(1);
      for (let i = view.$.zero; i < 5; i++) {
        const height = 0.012 + 0.075 * d.f32(i);
        const near = field(p + n * height, SLACK.near);
        // Glass and ghosts barely occlude
        occ += (height - near.x) * w * std.select(d.f32(1), d.f32(0.2), near.y > MAT.glass - 0.5);
        w *= 0.72;
      }
      ao = std.saturate(1 - 2.4 * occ);
    }
    // The soft shadow, only where the ray toward the key passes near a piece
    const L = d.vec3f(view.$.key);
    const sp = p + n * 0.004;
    const span = reachSpan(sp, L, d.f32(0.35));
    let light = d.f32(1);
    if (span.x < span.y) {
      // A fixed per pixel offset, about a step long, turns the last of the step banding into fine grain
      let st = std.max(span.x, 0.02) + randf.sample() * 0.09;
      let before = d.f32(1e10);
      for (let i = view.$.zero; i < COVE_STEPS; i++) {
        // The wide slack: a piece's real distance is read well out into its penumbra
        const hit = field(sp + L * st, SLACK.soft);
        const h = hit.x;
        if (hit.y > MAT.cyc - 0.5 && hit.y < MAT.glass - 0.5) {
          // A bounding sphere's stand in distance: step on it, never darken by it
          before = 1e10;
          st += std.clamp(h, 0.03, 0.14);
          if (st > span.y) {
            break;
          }
          continue;
        }
        if (hit.y > MAT.glass - 0.5) {
          // Glass or a ghost: a lighter, soft edged shadow (as in lightAt), and the ray carries on through
          const k = std.saturate((PENUMBRA * std.max(h, 0)) / std.max(st, 0.0001));
          const veil = veilOf(hit.y);
          light = std.min(light, veil + (1 - veil) * k);
          before = 1e10;
          st += std.clamp(std.abs(h), 0.012, 0.14);
          if (st > span.y) {
            break;
          }
          continue;
        }
        if (h < 0) {
          light = 0;
          break;
        }
        // (When the distance grows faster than the estimate allows, keep the plain distance.)
        const y = (h * h) / (2 * before);
        const across = std.select(h, std.sqrt(std.max(h * h - y * y, 0)), y < h);
        light = std.min(light, (PENUMBRA * across) / std.max(st - y, 0.0001));
        before = h;
        st += std.clamp(h, 0.03, 0.14);
        if (light < 0.002 || st > span.y) {
          break;
        }
      }
    }
    const sh = std.saturate(light);
    return d.vec2f(sh * sh * (3 - 2 * sh), ao);
  };

  /** The soft air glow around each visible tube in front of `tEnd` along the ray. */
  const tubeGlow = (ro: d.v3f, rd: d.v3f, tEnd: number) => {
    'use gpu';
    let glow = d.f32(0);
    for (let k = view.$.lo; k <= view.$.hi; k++) {
      const tube = slots.$[k].tubeA;
      if (tube.w > 0) {
        const a = tube.xyz;
        const ab = slots.$[k].tubeB.xyz - a;
        const w = ro - a;
        const b = std.dot(rd, ab);
        const c = std.dot(ab, ab);
        const dd = std.dot(rd, w);
        const e = std.dot(ab, w);
        const u = std.saturate((e - b * dd) / std.max(c - b * b, 1e-6));
        const t = std.max(b * u - dd, 0);
        if (t < tEnd + 0.02) {
          const gap = std.length(w + rd * t - ab * u);
          const x = gap / 0.05;
          // A thin hot core along the tube's axis (the tone curve whitens only this), then the halo
          const c = gap / (tube.w * 0.28);
          glow += slots.$[k].tubeB.w * (std.exp(-c * c) * 4 + std.exp(-x * x) * 0.5 + (0.07 * std.saturate(1 - gap / 0.9)) / (1 + gap * gap * 30));
        }
      }
    }
    return view.$.neon * (glow * (1 + view.$.pulse * 1.2));
  };

  return { trace, coveLight, tubeGlow, shadeSurface, STUDIO };
}

export type StudioShading = ReturnType<typeof createShading>;
