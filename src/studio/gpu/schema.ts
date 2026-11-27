/**
 * The studio's GPU data and world constants, shared by the shader side (field.ts, shade.ts,
 * scene.ts) and the page side (director.ts, mount.ts). Schemas and numbers only.
 *
 * World units are metres. y is up. The sculptures stand in a row along +x, SPACING apart, in
 * SHOT_IDS order, each at z = 0. The cyclorama is one endless surface: the floor (y = 0) curves
 * up into the back wall (z = -CYC.wall) through a quarter circle of radius CYC.fillet, and runs
 * forever along x.
 */
import { d } from 'typegpu';
import { MATERIALS, SHOT_IDS } from '../contract.ts';

/** One slot per shot, in page order. */
export const SLOTS = SHOT_IDS.length;

/**
 * Metres between neighbouring sculptures along x. Wide enough that a dolly from one shot to the
 * next carries the first sculpture fully off a 1440 px screen before the second comes in.
 */
export const SPACING = 12;

/** The cyclorama: the back wall's distance behind the sculptures and the floor to wall curve. */
export const CYC = { wall: 2.7, fillet: 1.7 } as const;

/**
 * Material ids. The contract's ids plus the renderer's own (never renumbered). `glass` (9) is a
 * see through frosted shell: shaded like `frosted`, but the camera ray goes on through it
 * (veiled, most at the rim) to whatever is inside or behind; build it as a thin shell
 * (abs(sdf) - wall). Sculptors import MAT from here for it.
 */
export const MAT = { ...MATERIALS, cyc: 8, glass: 9, ghost: 10 } as const;
/*
 * `ghost` (10) is a shadow proxy for a particle cloud: camera rays and mirrors pass straight
 * through it (it is never drawn), but to the key light it is a veil, like glass, so a standing
 * point cloud casts a soft shadow on its plinth and the floor. Build it as a thin slab the shape
 * of the cloud's silhouette, lifted a little off the plinth (see shade.ts, GHOST_SHADOW).
 */

/**
 * The page ground, --studio (#dfe0e4), in linear light. The cyclorama is lit to exactly this
 * radiance where nothing shades it, and the final pass leaves values under 0.8 untouched, so the
 * empty studio encodes back to the page's own grey.
 */
export const STUDIO_LINEAR: readonly [number, number, number] = [0.7379, 0.7454, 0.7758];

/**
 * Per frame view. Positions are world metres; `principal` and `viewport` are CSS px from the
 * canvas's top left. `pixel` is the world size of one rendered pixel at one metre (for hit
 * tolerance). `lo`..`hi` are the slots the field evaluates this frame (the two or three nearest
 * the camera). `zero` is always 0 (see below). `neon` is the active shot's tube colour in linear light, eased between shots.
 */
export const View = d.struct({
  origin: d.vec3f,
  focal: d.f32,
  right: d.vec3f,
  pixel: d.f32,
  up: d.vec3f,
  time: d.f32,
  forward: d.vec3f,
  pulse: d.f32,
  key: d.vec3f,
  grain: d.f32,
  neon: d.vec3f,
  frame: d.f32,
  principal: d.vec2f,
  viewport: d.vec2f,
  /** Maps the march's uv to the cove texture: scale (region / size) in xy, one texel in zw. */
  cove: d.vec4f,
  lo: d.u32,
  hi: d.u32,
  /** Always 0. Loops start from it so the shader compiler keeps them as loops instead of unrolling the whole field into each tap. */
  zero: d.u32,
});
export type ViewValue = d.Infer<typeof View>;

/**
 * One slot, written by the page side. `reach` is a world sphere around the plinth, the sculpture
 * and the tube: rays and shadows outside every active reach skip the field. `plinth` holds the
 * plinth's half extents and (w) its top height, 0 without a plinth. `bound` is the sculpture's
 * world bounding sphere. `tubeA`/`tubeB` are the tube light's ends in world space; `tubeA.w` is
 * the visible tube's radius (0: light only, no tube), `tubeB.w` the light's strength. `misc` is
 * (turntable angle in radians, distance function index, slot x in metres, unused).
 */
export const Slot = d.struct({
  reach: d.vec4f,
  plinth: d.vec4f,
  bound: d.vec4f,
  tubeA: d.vec4f,
  tubeB: d.vec4f,
  misc: d.vec4f,
});
export type SlotValue = d.Infer<typeof Slot>;

/**
 * The particle cloud (particles.ts): one per page, the hero's portrait. `origin` is the world
 * point the cloud's local space hangs from (its slot's x, the plinth top, z 0). `time` is the
 * cloud's own clock, seconds since it first came near the viewport, frozen while motion is
 * paused. `cursor` is the world point under the mouse on the cloud's plane and `cursorOn` 1 while
 * a mouse is over the page. `count` is the dots in use. `spread` is the radius the seed kernel
 * scatters dots over (0 seeds them at rest, for posters).
 */
export const Cloud = d.struct({
  origin: d.vec3f,
  time: d.f32,
  cursor: d.vec3f,
  cursorOn: d.f32,
  count: d.u32,
  spread: d.f32,
  dt: d.f32,
  pad: d.f32,
});
export type CloudValue = d.Infer<typeof Cloud>;

/**
 * One dot of a cloud, from its formation (CPU): `home` is where it belongs in the sculpture's
 * local space (metres) and its radius in w; `tone` is (material id, arrival delay in seconds,
 * a random seed 0..1, unused).
 */
export const Dot = d.struct({
  home: d.vec4f,
  tone: d.vec4f,
});
/** A dot's moving state: world position (xyz) and velocity (xyz), metres and metres per second. */
export const Mote = d.struct({
  position: d.vec4f,
  velocity: d.vec4f,
});
