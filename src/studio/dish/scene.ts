/**
 * A Physarum slime mould in a round petri dish of frosted agar, growing from the centre towards
 * the notebook entries laid out as clay flakes. Outside the dish the picture is transparent, so
 * the studio shows through. Ported from Culture (src/lab/gpu/scene.ts on exp/gpu-lab), with a
 * capture mode added for the poster.
 */
import { bloom, clock, finish, pipelines, targets, type Frame, type Surface } from '@typegpu/kit';
import { d, type TgpuRoot } from 'typegpu';
import { createAgents } from './agents.ts';
import { CONFINE, createAgar, sheetAt, World } from './agar.ts';
import { DISH_RADIUS } from './foods.ts';
import { createOats } from './oats.ts';
import { createTrail, TRAIL } from './trail.ts';
import { createVeins, VEINS } from './veins.ts';

const STEP = 1 / 60;
/**
 * Simulated seconds per real second. Slowing the whole simulation keeps its look and lets the
 * growth read as growth, reaching the food over about fifteen seconds; it also halves the GPU work.
 */
const RATE = 0.55;
const HDR = 'rgba16float';
/** How much of the bloom the final pass adds. */
const GLOW = 0.2;
const DEGREES = Math.PI / 180;
/**
 * Capture mode: simulation steps per frame (a fixed count, so the poster is the same on every
 * run) and the simulated seconds the culture grows before the poster is taken: far enough to
 * have found the entries, about 3 s of real time at 60 Hz.
 */
const CAPTURE_STEPS = 4;
const CAPTURE_SECONDS = 9;
/** Simulation steps a live frame runs at most once the culture is grown. */
const LIVE_STEPS = 4;
/**
 * Warm up (live mode): before the dish is shown, the culture grows this many simulated seconds
 * in bursts of WARM_STEPS a frame (about a dozen frames), so the visitor meets a network that has
 * reached the entries and is still extending, instead of a seed regrowing under the poster.
 */
const WARM_SECONDS = 5.5;
const WARM_STEPS = 24;

export interface SceneOptions {
  /** Agents the mould grows to. Default 140,000. */
  readonly count?: number;
  /** Trail grid cells along each side. Default 1024. */
  readonly grid?: number;
  /** Poster capture: fixed steps per frame, no streaming pulse, `captured` once grown. */
  readonly capture?: boolean;
}

/** The mould's tuning: sensing, steering, laying trail and how fast it grows and starves. */
export const TUNING = {
  sensorAngle: 32,
  sensorDistance: 20,
  turn: 42,
  speed: 1.1,
  deposit: 0.5,
  doubling: 1.8,
  endurance: 3.5,
  food: 100,
};

export async function createScene(root: TgpuRoot, surface: Surface, options: SceneOptions = {}) {
  const { count = 140_000, grid = 1024, capture = false } = options;
  const values = { count, ...TUNING, ...TRAIL, ...VEINS };

  const sim = clock.fixedStep({ step: STEP, maxSteps: capture ? CAPTURE_STEPS : WARM_STEPS });
  const world = root.createUniform(World, {
    size: d.vec2f(surface.width, surface.height),
    time: 0,
  });
  const screen = targets.create(root, surface, { hdr: { format: HDR, sampled: true } });
  const agar = createAgar(root, world, { format: HDR });
  const oats = createOats(root, { size: grid });
  const trail = createTrail(root, { size: grid });
  const agents = createAgents(root, trail, { capacity: count, food: oats.foodAt });
  agents.set({
    count: values.count,
    sensorAngle: values.sensorAngle * DEGREES,
    sensorDistance: values.sensorDistance,
    turn: values.turn * DEGREES,
    speed: values.speed,
    deposit: values.deposit,
    hunger: STEP / values.endurance,
  });
  oats.set(values.food);
  const veins = createVeins(root, world, { trail, oats, format: HDR });
  // A still poster has no streaming wave
  if (capture) veins.look.write({ light: 1, pulse: 0 });
  const hdr = () => screen.textures.hdr;
  const glow = bloom.create(root, { source: hdr, settings: { threshold: 1, knee: 0.5 } });
  const final = finish.create(root, {
    format: surface.format,
    source: hdr,
    glow,
    alpha: 'premultiplied',
    // No tone curve: the agar and mould colours are picked to match the page's tokens, and a
    // curve's toe would shift the cobalt. Only the violet fronts run over white, for the bloom
    tone: null,
    settings: { glowIntensity: GLOW, vignette: 0 },
  });
  await pipelines.compile([agar, oats, trail, agents, veins, glow, final]);

  let scattering = true;
  let born = 0;
  /** Real seconds since the scene started, for the streaming pulse. */
  let seconds = 0;
  /** Capture mode: true once the culture has grown for CAPTURE_SECONDS. */
  let captured = false;
  /** Live mode: true once the warm up is done (always true for a capture, which has its own gate). */
  let grown = capture;

  const pointing = {
    /**
     * Drops a crumb at `x`, `y` from 0 to 1 across the canvas, +y down. Presses outside the
     * agar are ignored. Returns whether a crumb was dropped.
     */
    press(x: number, y: number) {
      const at = sheetAt(d.vec2f(x * 2, y * 2), d.vec2f(2, 2));
      if (Math.hypot(at.x, at.y) > DISH_RADIUS * CONFINE * 0.94) return false;
      oats.drop(at);
      return true;
    },
  };

  return {
    pointing,
    /** Capture mode only: whether the poster is ready to take. */
    get captured() {
      return captured;
    },
    /** Live mode: whether the culture has grown enough to be shown. */
    get grown() {
      return grown;
    },

    frame(frame: Frame) {
      if (screen.fit()) world.patch({ size: d.vec2f(screen.width, screen.height) });

      // In capture mode the clock is fed exactly CAPTURE_STEPS steps a frame whatever the frame
      // rate, so the culture is the same shape at the same frame on every run; while warming up it
      // takes WARM_STEPS a frame; live, real time at RATE, never more than LIVE_STEPS a frame
      const dt = capture ? STEP * CAPTURE_STEPS : !grown ? STEP * WARM_STEPS : Math.min(frame.dt * RATE, STEP * LIVE_STEPS);
      seconds += frame.dt;
      const steps = sim.update(dt);
      world.patch({ time: capture ? 0 : seconds });
      if (steps > 0) {
        agents.grow(sim.time - born, values.doubling);
      }
      if (scattering) {
        agents.scatter(frame.encoder);
        born = sim.time;
      }
      scattering = false;
      oats.paint(frame.encoder);
      for (let i = 0; i < steps; i++) {
        const pass = frame.encoder.beginComputePass();
        agents.move(pass);
        trail.spread(pass);
        pass.end();
      }
      if (capture && !captured && sim.time - born >= CAPTURE_SECONDS) captured = true;
      if (!grown && sim.time - born >= WARM_SECONDS) grown = true;

      // The agar writes every pixel, transparent outside the dish, so no clear is needed
      const pass = frame.encoder.beginRenderPass({ colorAttachments: { view: screen.views.hdr } });
      agar.draw(pass);
      veins.draw(pass);
      pass.end();

      glow.record(frame);
      final.record(frame, surface.view(frame));
    },

    destroy() {
      for (const made of [screen, oats, trail, agents, glow]) made.destroy();
    },
  };
}
