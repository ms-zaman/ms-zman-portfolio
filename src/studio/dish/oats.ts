import { baker } from '@typegpu/kit';
import { d, std, type TgpuCommandEncoder, type TgpuRoot } from 'typegpu';
import { DISH_RADIUS, foods } from './foods.ts';

/** Maximum flake count: the laid foods plus room for flakes a visitor drops. */
const MOST = 32;
/** How fast a flake's body shading falls off from its centre, in flake radii. */
const BODY = 1.6;
/** How fast a flake's halo falls off from its centre, in flake radii. */
const HALO = 0.22;
/** Radians each flake turns from the one laid before it. */
const TURN = 2.4;
/** Half-length and half-width in sheet units: open source entries are big flakes, the rest crumbs. */
const CASE = d.vec2f(0.05, 0.037);
const CRUMB = d.vec2f(0.032, 0.025);

/**
 * Flake centre in sheet coordinates from -1 to 1, half-length and half-width, angle in radians
 * and a seed that gives each flake its own ragged outline.
 */
const Oat = d.struct({ at: d.vec2f, size: d.vec2f, angle: d.f32, seed: d.f32 });

/**
 * Flake count, attraction strength and attraction range in sheet units. The sheet spans -1 to
 * 1.
 */
export const Food = d.struct({ count: d.u32, strength: d.f32, reach: d.f32 });

/** The notebook entries, laid in the dish: dish coordinates scaled to sheet coordinates. */
const LAID = foods.map((food, i) => ({
  at: d.vec2f(food.at[0] * DISH_RADIUS, food.at[1] * DISH_RADIUS),
  size: food.size === 'case' ? CASE : CRUMB,
  angle: i * TURN,
  seed: i * 1.7,
}));

const rotate = (v: d.v2f, angle: number) => {
  'use gpu';
  const c = std.cos(angle);
  const s = std.sin(angle);
  return d.vec2f(c * v.x - s * v.y, s * v.x + c * v.y);
};

/**
 * Paints food into a texture matching the trail grid when flakes change. Each cell stores
 * coverage, attraction, body shading and halo glow.
 */
export function createOats(root: TgpuRoot, options: { size: number }) {
  const { size } = options;
  const oats = root.createReadonly(d.arrayOf(Oat, MOST));
  const food = root.createUniform(Food);
  const texture = root
    .createTexture({ size: [size, size], format: 'rgba16float' })
    .$usage('storage', 'sampled');
  const reading = texture.createView(d.texture2d(d.f32));
  const smooth = root.createSampler({ magFilter: 'linear', minFilter: 'linear' });

  const painting = baker.create(root, texture, {
    texel: (uv) => {
      'use gpu';
      const at = uv * 2 - 1;
      const cell = 2 / size;
      let cover = d.f32(0);
      let smell = d.f32(0);
      let body = d.f32(0);
      let halo = d.f32(0);

      for (let i = d.u32(0); i < food.$.count; i++) {
        const oat = oats.$[i];
        // Transform the ellipse into a unit circle before measuring distance, then rough up
        // the outline so the flakes look rolled rather than drawn
        const local = rotate(at - oat.at, -oat.angle) / oat.size;
        const around = std.atan2(local.y, local.x);
        const ragged =
          1 + 0.09 * std.sin(around * 3 + oat.seed) + 0.05 * std.sin(around * 7 + oat.seed * 2.3);
        const r = std.length(local) / ragged;
        const edge = (r - 1) * std.min(oat.size.x, oat.size.y);
        cover = std.max(cover, std.smoothstep(cell, -cell, edge));
        const reach = std.max(edge, 0) / food.$.reach;
        smell += std.exp(-reach * reach);
        body = std.max(body, std.exp(-r * r * BODY));
        halo += std.exp(-r * r * HALO);
      }

      return d.vec4f(cover, smell, body, halo);
    },
  });
  const written = { count: LAID.length, strength: 1, reach: 0.2 };
  let dropped = 0;
  let changed = true;

  oats.write(LAID);

  return {
    /**
     * Samples food at grid coordinates `uv` from 0 to 1. Returns attraction in `x` and flake
     * coverage in `y`.
     */
    foodAt: (uv: d.v2f) => {
      'use gpu';
      const found = std.textureSampleLevel(reading.$, smooth.$, uv, 0).xy;
      return d.vec2f(found.y * food.$.strength, found.x);
    },
    /** Returns coverage in `x`, body shading in `y` and halo glow in `z` at grid coordinates `uv`. */
    lookAt: (uv: d.v2f) => {
      'use gpu';
      const found = std.textureSampleLevel(reading.$, smooth.$, uv, 0);
      return d.vec3f(found.x, found.z, found.w);
    },
    initAsync: () => painting.initAsync(),

    set(strength: number) {
      written.strength = strength;
      food.write(written);
    },

    /**
     * Adds a crumb at sheet coordinates `at`, from -1 to 1. Once the spare slots are full it
     * replaces the oldest dropped crumb; the laid foods always stay.
     */
    drop(at: d.v2f) {
      const spare = MOST - LAID.length;
      const slot = LAID.length + (dropped % spare);
      oats.patch({ [slot]: { at, size: CRUMB, angle: dropped * TURN + 1, seed: dropped * 2.9 + 5 } });
      dropped++;
      written.count = LAID.length + Math.min(dropped, spare);
      food.write(written);
      changed = true;
    },

    /** Repaints only when flakes have changed. */
    paint(encoder: TgpuCommandEncoder) {
      if (!changed) return;
      changed = false;
      painting.record(encoder);
    },

    destroy() {
      texture.destroy();
      oats.buffer.destroy();
    },
  };
}

export type Oats = ReturnType<typeof createOats>;
