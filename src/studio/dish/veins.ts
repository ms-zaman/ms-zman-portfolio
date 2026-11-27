/**
 * The mould on the agar: cobalt glaze in the body of the network, brightening to the section's
 * violet neon at the thin, active fronts (which are the only thing that blooms), and the food
 * laid out as clay specks. Ported from Culture's chartreuse veins (src/lab/gpu/veins.ts on
 * exp/gpu-lab); only the palette changed.
 */
import { pipelines } from '@typegpu/kit';
import {
  common,
  d,
  std,
  tgpu,
  type TgpuRenderCommands,
  type TgpuRoot,
  type TgpuUniform,
} from 'typegpu';
import { AGAR_EDGE, dishAt, hex, sheetAt, smoothing, World } from './agar.ts';
import type { Oats } from './oats.ts';
import type { Trail } from './trail.ts';

/**
 * Colour ramp for trail density: the faint growing fronts in the violet neon, settling through
 * cobalt glaze into deep cobalt at the thick trunks and hubs.
 */
const VIOLET = hex(0x9b6bff);
const VIOLET_PALE = hex(0xc3a8ff);
const COBALT = hex(0x1f30e0);
const COBALT_DEEP = hex(0x121c8f);
/**
 * Food flakes: matte terracotta chips on the glass. The clay token lifted toward the agar
 * (about 70% clay) and a rim only a little deeper, so they read as ceramic, not organic.
 */
const CLAY = hex(0xc8705a);
const CLAY_RIM = hex(0xa6513c);
/** How far a flake's shadow falls from it, away from the key light, in grid coordinates. */
const SHADOW = d.vec2f(0.0022, 0.003);
/**
 * Trail density at the top of the colour ramp. The tone curve compresses the density range while
 * preserving fine threads and bright hubs.
 */
export const FULL = 18;
/** Gain for faint trails in the tone curve. */
export const GAIN = 0.6;
/** Pulse period in seconds. */
const PERIOD = 3.5;
/** Waves between the centre and the edge at once. */
const WAVES = 1.6;

/** How bright the mould is and how strongly it pulses, each 0 to 2. */
export const Look = d.struct({ light: d.f32, pulse: d.f32 });

/** Maps tone from 0 to 1 to a colour. The fronts run a little above white in blue, for the bloom. */
export const ramp = (tone: number) => {
  'use gpu';
  let color = std.mix(VIOLET_PALE, VIOLET, std.smoothstep(0.04, 0.22, tone));
  color = std.mix(color, COBALT, std.smoothstep(0.3, 0.6, tone));
  color = std.mix(color, COBALT_DEEP, std.smoothstep(0.72, 0.98, tone));
  // The active fronts glow: the thin fresh trail sits under the violet neon
  const front = std.smoothstep(0.08, 0.2, tone) * (1 - std.smoothstep(0.26, 0.42, tone));
  return color * (1 + 0.42 * front);
};

/** How opaque the mould is at a tone: faint threads let the agar through. */
const cover = (tone: number) => {
  'use gpu';
  return std.smoothstep(0.03, 0.4, tone);
};

export const VEINS = { light: 1, pulse: 1 };

/**
 * Maps trail density through a tone curve and colour ramp and lays it over the agar, with the
 * clay flakes on top. Everything stays inside the agar edge.
 */
export function createVeins(
  root: TgpuRoot,
  world: TgpuUniform<typeof World>,
  options: { trail: Trail; oats: Oats; format: GPUTextureFormat },
) {
  const { trail, oats, format } = options;
  const look = root.createUniform(Look, VEINS);

  const veins = tgpu.fragmentFn({ in: { pixel: d.builtin.position }, out: d.vec4f })(({
    pixel,
  }) => {
    'use gpu';
    const at = sheetAt(pixel.xy, world.$.size);
    const uv = at * 0.5 + 0.5;
    const aa = smoothing(world.$.size);
    const inside = 1 - std.smoothstep(AGAR_EDGE - aa * 2, AGAR_EDGE, dishAt(at));

    // Average nearby cells to hide grain from individual agents
    const reach = 0.75 / d.f32(trail.size);
    const density =
      (trail.at(uv) * 2 +
        trail.at(uv + d.vec2f(reach, 0)) +
        trail.at(uv - d.vec2f(reach, 0)) +
        trail.at(uv + d.vec2f(0, reach)) +
        trail.at(uv - d.vec2f(0, reach))) /
      6;
    const tone = std.log(1 + density * GAIN) / std.log(1 + FULL * GAIN);

    // Outward waves of brightness imitate shuttle streaming
    const swirl = 0.15 * std.sin(std.atan2(at.y, at.x) * 3 + std.length(at) * 5);
    const phase = world.$.time / PERIOD - std.length(at) * WAVES + swirl;
    const wave = std.sin(phase * Math.PI * 2) * std.smoothstep(0.55, 0.9, tone);
    const pulse = 1 + 0.25 * look.$.pulse * wave;

    const alpha = cover(tone);
    const mould = d.vec4f(ramp(tone) * (look.$.light * pulse) * alpha, alpha);

    // Flakes sit on the mould: flat terracotta bodies with a thin, slightly deeper rim and a small
    // soft shadow cast away from the key light; no halo bleed onto the agar
    const oat = oats.lookAt(uv);
    const caster = oats.lookAt(uv - SHADOW).x;
    let color = d.vec4f(0, 0, 0, 0.3 * std.max(caster - oat.x, 0));
    color = mould + color * (1 - mould.w);
    const flake = std.mix(CLAY_RIM, CLAY, std.smoothstep(0.0, 0.45, oat.y)) * (1 + 0.08 * oat.y);
    color = color * (1 - oat.x) + d.vec4f(flake * oat.x, oat.x);
    return color * inside;
  });

  const drawing = root.createRenderPipeline({
    vertex: common.fullScreenTriangle,
    fragment: veins,
    targets: { format, blend: pipelines.blend.over },
  });

  return {
    look,
    initAsync: () => drawing.initAsync(),
    draw(pass: TgpuRenderCommands) {
      pass.setPipeline(drawing);
      pass.draw(3);
    },
  };
}
