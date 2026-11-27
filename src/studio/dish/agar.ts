/**
 * The petri dish on the studio bench: a frosted, pale agar (the page's --studio-2 with a faint
 * inner shadow towards the rim), a glass wall with one highlight on the key light's side, and a
 * soft shadow on the bench. Ported from Culture's crystal violet dish (src/lab/gpu/agar.ts on
 * exp/gpu-lab); only the palette and the light changed.
 */
import { hexToRgb, srgbToLinear } from '@typegpu/color';
import { perlin2d } from '@typegpu/noise';
import {
  common,
  d,
  std,
  tgpu,
  type TgpuRenderCommands,
  type TgpuRoot,
  type TgpuUniform,
} from 'typegpu';
import { DISH_RADIUS } from './foods.ts';

/** Picture size in pixels and elapsed growth time in seconds. */
export const World = d.struct({ size: d.vec2f, time: d.f32 });

/** Converts an sRGB hex colour, such as 0x1f30e0, to linear light. */
export const hex = (rgb: number) => srgbToLinear(hexToRgb(rgb));

/** Where the agar meets the glass wall, in dish radii. The mould never crosses it. */
export const AGAR_EDGE = 0.962;
/** Where the agents turn back, in dish radii: a little inside the agar edge. */
export const CONFINE = 0.935;

/** Frosted agar: the page's lifted panel grey in the middle, the recessed grey at the rim. */
const AGAR_MIDDLE = hex(0xecedf0);
const AGAR_RIM = hex(0xd2d3d9);
/** Where the key light falls on the agar. */
const AGAR_LIGHT = hex(0xf7f7f9);
/** The glass wall, seen against the bench, and its highlight and outer edge. */
const GLASS = hex(0xf4f5f8);
const GLASS_LIGHT = hex(0xffffff);
const GLASS_EDGE = hex(0xa9acb5);
/** The meniscus, where the agar climbs the glass: a shade darker, then a thin bright line. */
const MENISCUS_SHADE = hex(0xc4c6cd);
/** The studio's key light hangs up and to the left. */
const LAMP = d.vec2f(-0.6, -0.8);

/**
 * Sheet coordinates have (0, 0) at the picture centre, with y pointing down. One unit is half
 * the picture's longer side. The mould grid covers -1 to 1 on both axes; on the square dish
 * canvas the rim sits at `DISH_RADIUS`.
 */
export const sheetAt = (pixel: d.v2f, size: d.v2f) => {
  'use gpu';
  return ((pixel - size * 0.5) * 2) / std.max(size.x, size.y);
};

/** Distance from the dish centre in dish radii. */
export const dishAt = (at: d.v2f) => {
  'use gpu';
  return std.length(at) / DISH_RADIUS;
};

/** Dish radii covered by one and a half pixels, for smooth edges. */
export const smoothing = (size: d.v2f) => {
  'use gpu';
  return 3 / (std.max(size.x, size.y) * DISH_RADIUS);
};

/** Composites premultiplied `top` over premultiplied `bottom`. */
const over = (top: d.v4f, bottom: d.v4f) => {
  'use gpu';
  return top + bottom * (1 - top.w);
};

/** A thin bright line at `at` dish radii, `width` wide. */
const gauss = (r: number, at: number, width: number) => {
  'use gpu';
  const x = (r - at) / width;
  return std.exp(-x * x);
};

/** A band from `from` to `to` dish radii, with soft edges `aa` wide. */
const band = (r: number, from: number, to: number, aa: number) => {
  'use gpu';
  return std.smoothstep(from - aa, from, r) * (1 - std.smoothstep(to, to + aa, r));
};

/**
 * Draws the petri dish with premultiplied alpha: a soft shadow on the bench, the glass wall, its
 * highlight and the frosted agar. Outside the shadow the picture is fully transparent, so the
 * studio shows through.
 */
export function createAgar(
  root: TgpuRoot,
  world: TgpuUniform<typeof World>,
  options: { format: GPUTextureFormat },
) {
  const { format } = options;
  const ground = tgpu.fragmentFn({ in: { pixel: d.builtin.position }, out: d.vec4f })(({
    pixel,
  }) => {
    'use gpu';
    const at = sheetAt(pixel.xy, world.$.size);
    const r = dishAt(at);
    const aa = smoothing(world.$.size);
    const lamp = std.normalize(LAMP);
    const facing = std.dot(at / std.max(std.length(at), 0.0001), lamp);

    // A soft shadow under the dish, dropped a little away from the key light. It fades out
    // before the canvas edge so nothing is clipped
    const shadowR = dishAt(at - d.vec2f(0.012, 0.02));
    const shade = 0.16 * (1 - std.smoothstep(0.96, 1.04, shadowR));
    let color = d.vec4f(0, 0, 0, shade);

    // The glass wall: a pale ring, a bright line on the lamp side and a fine darker outer edge
    const wall = band(r, AGAR_EDGE, d.f32(1), aa);
    const shine = gauss(r, 0.985, 0.006) * (0.3 + 0.7 * std.saturate(facing));
    const outer = gauss(r, 0.997, 0.004);
    let glass = d.vec4f(GLASS * 0.55, 0.55) * wall;
    glass = over(d.vec4f(GLASS_EDGE * 0.7, 0.7) * outer * wall, glass);
    glass = over(d.vec4f(GLASS_LIGHT * 0.9, 0.9) * shine * wall, glass);
    color = over(glass, color);

    // The agar: frosted and pale, with a faint inner shadow towards the rim and the key light
    // falling softly on the lamp side
    const depth = std.smoothstep(0.2, 1, r * r);
    let agar = std.mix(AGAR_MIDDLE, AGAR_RIM, depth * 0.85);
    const glow = std.exp(-std.dot(at - lamp * 0.3, at - lamp * 0.3) * 3.0);
    agar = std.mix(agar, AGAR_LIGHT, glow * 0.45);
    // Poured agar is never perfectly even: a faint cloudiness, a couple of percent either way
    const cloud = perlin2d.sample(at * 3.5) * 0.6 + perlin2d.sample(at * 11 + 7) * 0.4;
    agar = agar * (1 + 0.025 * cloud);
    // The meniscus shades just inside the edge, where the agar climbs the glass, then catches
    // the lamp in one thin line
    agar = std.mix(agar, MENISCUS_SHADE, 0.7 * std.smoothstep(0.88, AGAR_EDGE, r));
    const lip = gauss(r, AGAR_EDGE - 0.006, 0.005);
    agar = std.mix(agar, GLASS_LIGHT, lip * (0.3 + 0.6 * std.saturate(facing)));
    const inside = 1 - std.smoothstep(AGAR_EDGE - aa, AGAR_EDGE, r);
    color = over(d.vec4f(agar, 1) * inside, color);

    return color;
  });

  const drawing = root.createRenderPipeline({
    vertex: common.fullScreenTriangle,
    fragment: ground,
    targets: { format },
  });

  return {
    initAsync: () => drawing.initAsync(),
    draw(pass: TgpuRenderCommands) {
      pass.setPipeline(drawing);
      pass.draw(3);
    },
  };
}
