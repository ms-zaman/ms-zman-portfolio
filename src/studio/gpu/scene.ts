/**
 * The studio scene for `web.host`: one full screen raymarch into an HDR target drawn below full
 * resolution, then bloom (only emitters and mirrored softboxes pass its threshold), the final
 * pass (a shoulder tone curve that leaves the page grey untouched, a whisper of film grain) into
 * an 8 bit target, and FXAA, which also upscales to the canvas.
 *
 * The page side (mount.ts) drives it through a `pilot` it passes in, asked once a frame for the
 * camera, the slots and the light.
 */
import { randf } from '@typegpu/noise';
import { bloom, finish, fxaa, memo, pipelines, profiler, targets, type Frame, type Surface } from '@typegpu/kit';
import { common, d, std, tgpu, type TgpuRoot } from 'typegpu';
import type { Sculpture } from '../registry.ts';
import { createField } from './field.ts';
import { pulse as pulseInput } from './kit.ts';
import { createParticles, DEPTH_FAR } from './particles.ts';
import { Cloud, SLOTS, Slot, View, type CloudValue, type SlotValue, type ViewValue } from './schema.ts';
import { createShading } from './shade.ts';

const HDR = 'rgba16float';
const LDR = 'rgba8unorm';
const COVE = 'rg16float';
/** The raymarch writes its hit distance here (distance / DEPTH_FAR); the particle pass tests against it. */
const DEPTH = 'depth24plus';
/** The cove pass's resolution, as a fraction of the march's: its light is soft, and shadows cost. */
const COVE_SCALE = 0.5;

/** What the pilot hands the scene each frame. Positions are world metres, screen values CSS px. */
export interface PilotFrame {
  view: Omit<ViewValue, 'pixel' | 'grain' | 'frame' | 'zero' | 'cove'>;
  /** The slot table, when it changed since the last frame (else null). */
  slots: SlotValue[] | null;
  /** False when nothing on screen moved since the last frame (a frozen, settled studio). */
  moving: boolean;
  /** The particle cloud this frame, or null while its shot is not near (the pass then skips). */
  cloud: CloudFrame | null;
}

/** The cloud's state for one frame (see Cloud in schema.ts). */
export interface CloudFrame {
  origin: [number, number, number];
  time: number;
  /** Seconds to step the simulation by this frame; 0 holds it (paused motion, capture). */
  dt: number;
  cursor: [number, number, number];
  cursorOn: boolean;
  /** When set, the dots are (re)seeded this frame, scattered by this many metres around their targets. */
  seed: number | null;
}

export interface Pilot {
  /** Called at the start of every frame with the seconds since the last. Null skips the frame. */
  update(dt: number): PilotFrame | null;
}

export interface SceneOptions {
  readonly lineup: readonly Sculpture[];
  readonly pilot: Pilot;
  /** Fraction of each canvas side the raymarch draws, read every frame (at most 1). */
  readonly scale: () => number;
  /** Room for this many dots in the particle cloud. */
  readonly dots: number;
}

/** GPU and CPU frame cost, ms (medians where the device can time passes), for tuning. */
export interface StudioStats {
  gpu: number | undefined;
  march: number | undefined;
  cove: number | undefined;
  cpu: number;
  frames: number;
  scale: number;
  width: number;
  height: number;
}

export async function createScene(root: TgpuRoot, surface: Surface, options: SceneOptions) {
  const { lineup, pilot } = options;

  const view = root.createUniform(View);
  const slots = root.createUniform(d.arrayOf(Slot, SLOTS));
  const pulse = root.createUniform(d.f32);
  const cloud = root.createUniform(Cloud);
  const F = createField(view, slots, lineup);
  const S = createShading(view, slots, F);
  const P = createParticles(root, { view, cloud, capacity: Math.max(1, options.dots), format: HDR, depthFormat: DEPTH, shading: S });

  const screen = targets.create(
    root,
    surface,
    {
      hdr: { format: HDR, sampled: true },
      ldr: { format: LDR, sampled: true },
      cove: { format: COVE, scale: COVE_SCALE, sampled: true },
      depth: { format: DEPTH },
    },
    { resolution: () => Math.min(1, Math.max(0.25, options.scale())) },
  );

  /** The camera's ray through the point `uv` (0..1 across the canvas, y down). */
  const rayAt = (uv: d.v2f) => {
    'use gpu';
    const px = uv * view.$.viewport;
    return std.normalize(
      view.$.forward * view.$.focal +
        view.$.right * (px.x - view.$.principal.x) +
        view.$.up * (view.$.principal.y - px.y),
    );
  };

  const coveLayout = tgpu.bindGroupLayout({
    cove: { texture: d.texture2d(d.f32) },
    smp: { sampler: 'filtering' },
  });
  const coveSampler = root.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'clamp-to-edge',
    addressModeV: 'clamp-to-edge',
  });
  const coveGroup = memo((texture: typeof screen.textures.cove) =>
    root.createBindGroup(coveLayout, { cove: texture, smp: coveSampler }),
  );

  /** The cove pass: shadow and occlusion on the cove, at COVE_SCALE of the march's resolution. */
  const coveFragment = tgpu.fragmentFn({ in: { uv: d.vec2f }, out: d.vec4f })(({ uv }) => {
    'use gpu';
    randf.seed2(uv * 1000);
    return d.vec4f(S.coveLight(d.vec3f(view.$.origin), rayAt(uv)), 0, 1);
  });

  const fragment = tgpu.fragmentFn({ in: { uv: d.vec2f }, out: { color: d.vec4f, depth: d.builtin.fragDepth } })(({ uv }) => {
    'use gpu';
    const at = std.clamp(uv * view.$.cove.xy, view.$.cove.zw * 0.5, view.$.cove.xy - view.$.cove.zw * 0.5);
    const cove = std.textureSampleLevel(coveLayout.$.cove, coveLayout.$.smp, at, 0).xy;
    const rd = rayAt(uv);
    const ro = d.vec3f(view.$.origin);
    const traced = S.trace(ro, rd, cove);
    let color = traced.xyz;
    color += S.tubeGlow(ro, rd, traced.w);
    // The first hit's distance, for the particle pass to test against (the open front reads 1)
    return { color: d.vec4f(color, 1), depth: std.saturate(traced.w / DEPTH_FAR) };
  });

  const march = root.with(pulseInput, pulse).createRenderPipeline({
    vertex: common.fullScreenTriangle,
    fragment,
    targets: { color: { format: HDR } },
    depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'always' },
  });
  const covePass = root
    .with(pulseInput, pulse)
    .createRenderPipeline({ vertex: common.fullScreenTriangle, fragment: coveFragment, targets: { format: COVE } });

  /**
   * Leaves everything up to 0.8 exactly as rendered (the page grey is 0.74 to 0.78), then rolls
   * highlights off by their brightest channel, scaling the colour as a whole, so a saturated neon
   * keeps its hue instead of clipping channel by channel toward white (lime and amber both read
   * pale yellow that way). Only the hottest cores, well past the shoulder, fade toward white.
   */
  const shoulder = (c: d.v3f) => {
    'use gpu';
    const k = 0.8;
    const peak = std.max(std.max(c.x, c.y), std.max(c.z, 0.0001));
    const mapped = k + (1 - std.exp(-std.max(peak - k, 0) / (1 - k))) * (1 - k);
    const scaled = c * (std.min(peak, mapped) / peak);
    const white = std.smoothstep(3.2, 8, peak) * 0.75;
    return std.mix(scaled, d.vec3f(mapped), white);
  };
  /** A whisper of film grain, different every frame. */
  const grain = (c: d.v3f, uv: d.v2f) => {
    'use gpu';
    randf.seed3(d.vec3f(uv * 4096, view.$.grain));
    return c + (randf.sample() - 0.5) * 0.011;
  };

  const source = () => screen.textures.hdr;
  /** Only saturated, bright colour glows: the neon, not the white plaster or a mirrored softbox. */
  const neonOnly = (c: d.v3f) => {
    'use gpu';
    const peak = std.max(std.max(c.x, c.y), c.z);
    const low = std.min(std.min(c.x, c.y), c.z);
    const chroma = (peak - low) / std.max(peak, 0.0001);
    return c * (std.smoothstep(0.35, 0.7, chroma) * std.smoothstep(0.8, 1.3, peak));
  };
  const glow = bloom.create(root, {
    source,
    region: screen.regions.hdr,
    levels: 5,
    bright: neonOnly,
    settings: { spread: 1 },
  });
  const final = finish.create(root, {
    format: LDR,
    source,
    region: screen.regions.hdr,
    glow,
    tone: shoulder,
    grade: grain,
    settings: { vignette: 0, dither: 1, glowIntensity: 0.55 },
  });
  const smooth = fxaa.create(root, {
    format: surface.format,
    source: () => screen.textures.ldr,
    region: screen.regions.ldr,
    settings: { subpixel: 0.5 },
  });
  await pipelines.compile([{ initAsync: () => march.initAsync() }, { initAsync: () => covePass.initAsync() }, P, glow, final, smooth]);
  if (import.meta.env.DEV) (window as unknown as { __studioWgsl: () => string }).__studioWgsl = () => tgpu.resolve([march, covePass]);

  const timer = profiler.create(root, { samples: 30, skip: 20 });
  const coveTimer = timer.timer('cove');
  const marchTimer = timer.timer('march');
  const smoothTimer = timer.timer('fxaa');

  const viewValue: ViewValue = {
    origin: d.vec3f(),
    focal: 1000,
    right: d.vec3f(1, 0, 0),
    pixel: 0.001,
    up: d.vec3f(0, 1, 0),
    time: 0,
    forward: d.vec3f(0, 0, -1),
    pulse: 0,
    key: d.vec3f(0, 1, 0),
    grain: 0,
    neon: d.vec3f(1, 0, 1),
    frame: 0,
    principal: d.vec2f(),
    viewport: d.vec2f(1, 1),
    cove: d.vec4f(1, 1, 0, 0),
    lo: 0,
    hi: 0,
    zero: 0,
  };

  const stats: StudioStats = { gpu: undefined, march: undefined, cove: undefined, cpu: 0, frames: 0, scale: 1, width: 0, height: 0 };
  let drawn = 0;
  const cloudValue: CloudValue = {
    origin: d.vec3f(),
    time: 0,
    cursor: d.vec3f(),
    cursorOn: 0,
    count: 0,
    spread: 0,
    dt: 0,
    pad: 0,
  };

  return {
    stats,
    /** Frames that actually drew. */
    get drawn() {
      return drawn;
    },
    /** The particle cloud: upload a formation's dots (see CloudSpec in contract.ts). */
    cloud: {
      upload(data: Float32Array, count: number) {
        P.upload(data, count);
      },
      get count() {
        return P.count;
      },
      get capacity() {
        return P.capacity;
      },
    },

    frame(frame: Frame) {
      const started = performance.now();
      const input = pilot.update(frame.dt);
      if (!input) return;
      if (input.slots) slots.write(input.slots);
      const seeding = input.cloud?.seed != null;
      if (!input.moving && !seeding && drawn > 2) return;

      screen.fit();
      const region = screen.regions.hdr;
      Object.assign(viewValue, input.view);
      viewValue.pixel = input.view.viewport.x / Math.max(region.width, 1) / Math.max(input.view.focal, 1);
      viewValue.grain = (drawn % 977) * 0.731;
      viewValue.frame = drawn;
      const coveTexture = screen.textures.cove;
      const coveRegion = screen.regions.cove;
      const [cw, ch] = [coveTexture.props.size[0], coveTexture.props.size[1] ?? 1];
      viewValue.cove = d.vec4f(coveRegion.width / cw, coveRegion.height / ch, 1 / cw, 1 / ch);
      view.write(viewValue);
      pulse.write(input.view.pulse);

      const shade = frame.encoder.beginRenderPass({
        colorAttachments: { view: screen.views.cove, loadOp: 'clear', storeOp: 'store', clearValue: [1, 1, 0, 1] },
        timestampWrites: coveTimer.writes(),
      });
      shade.setViewport(0, 0, coveRegion.width, coveRegion.height, 0, 1);
      shade.setPipeline(covePass);
      shade.draw(3);
      shade.end();

      const pass = frame.encoder.beginRenderPass({
        colorAttachments: { view: screen.views.hdr, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] },
        depthStencilAttachment: { view: screen.views.depth, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' },
        timestampWrites: marchTimer.writes(),
      });
      pass.setViewport(0, 0, region.width, region.height, 0, 1);
      pass.setPipeline(march);
      pass.setBindGroup(coveLayout, coveGroup(coveTexture));
      pass.draw(3);
      pass.end();

      // The particle cloud, over the raymarch and tested against its depth
      const c = input.cloud;
      if (c && P.count > 0) {
        cloudValue.origin = d.vec3f(...c.origin);
        cloudValue.time = c.time;
        cloudValue.cursor = d.vec3f(...c.cursor);
        cloudValue.cursorOn = c.cursorOn ? 1 : 0;
        cloudValue.count = P.count;
        cloudValue.spread = c.seed ?? 0;
        cloudValue.dt = Math.min(c.dt, 1 / 30);
        cloud.write(cloudValue);
        if (seeding || c.dt > 0) {
          const compute = frame.encoder.beginComputePass();
          if (seeding) P.seed(compute);
          else P.step(compute);
          compute.end();
        }
        const dotsPass = frame.encoder.beginRenderPass({
          colorAttachments: { view: screen.views.hdr, loadOp: 'load', storeOp: 'store' },
          depthStencilAttachment: { view: screen.views.depth, depthLoadOp: 'load', depthStoreOp: 'store' },
        });
        dotsPass.setViewport(0, 0, region.width, region.height, 0, 1);
        P.draw(dotsPass);
        dotsPass.end();
      }

      glow.record(frame);
      final.record(frame, screen.views.ldr, { viewport: { x: 0, y: 0, width: region.width, height: region.height } });
      smooth.record(frame, surface.view(frame), { timestampWrites: smoothTimer.writes() });
      timer.capture(frame);

      drawn++;
      stats.frames = drawn;
      stats.cpu = stats.cpu * 0.9 + (performance.now() - started) * 0.1;
      stats.gpu = timer.frame.ms;
      stats.march = marchTimer.ms;
      stats.cove = coveTimer.ms;
      stats.scale = region.width / Math.max(surface.width, 1);
      stats.width = region.width;
      stats.height = region.height;
    },

    destroy() {
      for (const made of [screen, glow, timer]) made.destroy();
    },
  };
}

export type StudioScene = Awaited<ReturnType<typeof createScene>>;
