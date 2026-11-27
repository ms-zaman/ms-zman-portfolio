/**
 * The particle pass: a standing point cloud in the studio, composited with the raymarch.
 *
 * One table of DOTS (from a formation on the CPU: where each dot belongs in its sculpture's local
 * space, its radius, its material, its arrival delay) and one table of MOTES (where each dot is
 * now, and how fast it moves). A compute step springs every mote toward its dot's goal: the
 * target, breathing and swaying a little with the cloud's clock, nudged by a slow drift of its
 * own and pushed aside by the cursor. The draw pass renders each mote as a camera facing disc,
 * shaded as a tiny sphere of its material by the studio's own shading (shade.ts), depth tested
 * against the raymarch's depth so the floor, the plinth and the pieces occlude it correctly.
 *
 * The cloud only exists while its shot is near (mount.ts decides); off screen nothing here runs.
 */
import { pipelines } from '@typegpu/kit';
import { d, std, tgpu, type TgpuComputePass, type TgpuRenderCommands, type TgpuRoot, type TgpuUniform } from 'typegpu';
import type { StudioShading } from './shade.ts';
import { Cloud, Dot, MAT, Mote, View } from './schema.ts';

const WORKGROUP = 64;
/** Spring stiffness (per s²) and damping (per s): a little under critical, so arrivals glide in and settle softly in about a second. */
const STIFFNESS = 30;
const DAMPING = 8;
/** Fastest a dot may fly, metres per second. */
const TOP_SPEED = 4;
/** The cursor pushes dots within this radius (metres) with this force (m/s²): a dimple, not a hole. */
const REPEL_RADIUS = 0.11;
const REPEL = 3;
/** Breathing (scale about the chest), sway (yaw about the cloud's axis) and each dot's own drift. */
const BREATH = 0.007;
const SWAY = 0.045;
const DRIFT = 0.0035;
/** The world distance one depth unit spans; the raymarch writes the same mapping (scene.ts). */
export const DEPTH_FAR = 60;

export interface ParticleOptions {
  readonly view: TgpuUniform<typeof View>;
  readonly cloud: TgpuUniform<typeof Cloud>;
  readonly capacity: number;
  readonly format: GPUTextureFormat;
  readonly depthFormat: GPUTextureFormat;
  readonly shading: StudioShading;
}

/** A cheap hash of a seed into a unit vector, for the scatter at seeding. */
const scatterOf = (seed: number, k: number) => {
  'use gpu';
  const a = seed * 6.2831853 * 7.13 + k * 2.399;
  const b = seed * 6.2831853 * 3.71 + k * 1.731;
  const r = 0.35 + 0.65 * std.fract(std.sin(seed * 127.1 + k * 311.7) * 43758.5453);
  return d.vec3f(std.cos(a) * std.sin(b), std.cos(b), std.sin(a) * std.sin(b)) * r;
};

export function createParticles(root: TgpuRoot, options: ParticleOptions) {
  const { view, cloud, capacity, format, depthFormat, shading } = options;

  const dotBuffer = root.createBuffer(d.arrayOf(Dot, capacity)).$usage('storage');
  const dots = dotBuffer.as('readonly');
  const moteBuffer = root.createBuffer(d.arrayOf(Mote, capacity)).$usage('storage');
  const motes = moteBuffer.as('mutable');
  const moteView = moteBuffer.as('readonly');

  /** Where dot `i` wants to be at cloud time `t`, in world space. */
  const goalOf = (i: number, t: number) => {
    'use gpu';
    const dot = dots.$[i];
    const seed = dot.tone.z;
    let p = d.vec3f(dot.home.xyz);
    // Breathing: the cloud swells about its chest, a slow in and out
    p = p * (1 + BREATH * std.sin(t * 0.9)) - d.vec3f(0, 0.55 * BREATH * std.sin(t * 0.9), 0);
    // Sway: a slow turn about the cloud's own axis
    const a = SWAY * std.sin(t * 0.31);
    const c = std.cos(a);
    const s = std.sin(a);
    p = d.vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
    // Each dot's own drift, tiny and out of step with its neighbours
    const w = seed * 6.2831853;
    p += d.vec3f(std.sin(t * 1.3 + w * 3), std.cos(t * 1.05 + w * 5), std.sin(t * 0.85 + w * 7)) * DRIFT;
    return cloud.$.origin + p;
  };

  /** Puts every mote at its goal, scattered by `cloud.spread` metres (0 seeds the settled cloud). */
  const seedKernel = tgpu.computeFn({
    workgroupSize: [WORKGROUP],
    in: { gid: d.builtin.globalInvocationId },
  })(({ gid }) => {
    'use gpu';
    const i = gid.x;
    if (i >= cloud.$.count) {
      return;
    }
    const dot = dots.$[i];
    const goal = goalOf(i, cloud.$.time);
    const away = scatterOf(dot.tone.z, d.f32(i & 7)) * cloud.$.spread;
    motes.$[i] = Mote({
      position: d.vec4f(goal + away, 0),
      velocity: d.vec4f(),
    });
  });

  const stepKernel = tgpu.computeFn({
    workgroupSize: [WORKGROUP],
    in: { gid: d.builtin.globalInvocationId },
  })(({ gid }) => {
    'use gpu';
    const i = gid.x;
    if (i >= cloud.$.count) {
      return;
    }
    const dot = dots.$[i];
    const t = cloud.$.time;
    // Before its moment, a dot hangs where it was seeded
    if (t < dot.tone.y) {
      return;
    }
    const m = motes.$[i];
    let position = d.vec3f(m.position.xyz);
    let velocity = d.vec3f(m.velocity.xyz);
    const goal = goalOf(i, t);
    let force = (goal - position) * STIFFNESS - velocity * DAMPING;
    if (cloud.$.cursorOn > 0.5) {
      const away = position - cloud.$.cursor;
      const reach = std.length(away);
      if (reach < REPEL_RADIUS && reach > 0.001) {
        const f = 1 - reach / REPEL_RADIUS;
        force += (away / reach) * (f * f * REPEL);
      }
    }
    const dt = cloud.$.dt;
    velocity += force * dt;
    const speed = std.length(velocity);
    if (speed > TOP_SPEED) {
      velocity = velocity * (TOP_SPEED / speed);
    }
    position += velocity * dt;
    motes.$[i] = Mote({ position: d.vec4f(position, 0), velocity: d.vec4f(velocity, 0) });
  });

  const vertex = tgpu.vertexFn({
    in: { vertexIndex: d.builtin.vertexIndex, instanceIndex: d.builtin.instanceIndex },
    out: {
      position: d.builtin.position,
      corner: d.vec2f,
      centre: d.vec3f,
      extent: d.interpolate('flat', d.vec2f),
      kind: d.interpolate('flat', d.f32),
    },
  })(({ vertexIndex, instanceIndex }) => {
    'use gpu';
    const m = moteView.$[instanceIndex];
    const dot = dots.$[instanceIndex];
    const corner = d.vec2f(d.f32(vertexIndex & 1), d.f32(vertexIndex >>> 1)) * 2 - 1;
    const centre = d.vec3f(m.position.xyz);
    const v = centre - view.$.origin;
    const depth = std.dot(v, view.$.forward);
    // Never smaller than about a rendered pixel, so the far cloud keeps its grain instead of flickering
    const px = view.$.pixel * std.max(depth, 0.05);
    const radius = std.max(dot.home.w, px * 0.8);
    const at = centre + view.$.right * (corner.x * radius) + view.$.up * (corner.y * radius);
    const w = at - view.$.origin;
    const z = std.dot(w, view.$.forward);
    const shown = instanceIndex < cloud.$.count && z > 0.02;
    const sx = (std.dot(w, view.$.right) / z) * view.$.focal + view.$.principal.x;
    const sy = view.$.principal.y - (std.dot(w, view.$.up) / z) * view.$.focal;
    const clip = d.vec2f((sx / view.$.viewport.x) * 2 - 1, 1 - (sy / view.$.viewport.y) * 2);
    return {
      position: d.vec4f(std.select(d.vec2f(-4, -4), clip, shown), std.saturate(std.length(v) / DEPTH_FAR), 1),
      corner,
      centre,
      extent: d.vec2f(radius, px),
      kind: dot.tone.x,
    };
  });

  const fragment = tgpu.fragmentFn({
    in: { corner: d.vec2f, centre: d.vec3f, extent: d.interpolate('flat', d.vec2f), kind: d.interpolate('flat', d.f32) },
    out: d.vec4f,
  })(({ corner, centre, extent, kind }) => {
    'use gpu';
    const q = std.dot(corner, corner);
    // Coverage: a one pixel soft edge, so small dots read as round grains, not squares
    const alpha = std.saturate(((1 - std.sqrt(q)) * extent.x) / std.max(extent.y, 1e-5) + 0.5);
    if (alpha <= 0.002) {
      std.discard();
    }
    // A tiny sphere: its normal from the disc, in the camera's frame
    const nz = std.sqrt(std.max(1 - q, 0));
    const n = std.normalize(view.$.right * corner.x + view.$.up * corner.y - view.$.forward * nz);
    const rd = std.normalize(centre - view.$.origin);
    // The dots low in the cloud sit in a little contact shade from the plinth
    const ao = std.mix(0.72, 1, std.smoothstep(0, 0.3, centre.y - cloud.$.origin.y));
    const color = shading.shadeSurface(centre, n, rd, d.i32(std.round(kind)), d.f32(1), ao);
    return d.vec4f(color, alpha);
  });

  const seeding = root.createComputePipeline({ compute: seedKernel });
  const stepping = root.createComputePipeline({ compute: stepKernel });
  const drawing = root.createRenderPipeline({
    vertex,
    fragment,
    targets: { format, blend: pipelines.blend.straight },
    primitive: { topology: 'triangle-strip' },
    depthStencil: { format: depthFormat, depthWriteEnabled: false, depthCompare: 'less' },
  });

  const workgroups = Math.ceil(capacity / WORKGROUP);
  const raw = root.unwrap(dotBuffer);
  let count = 0;

  return {
    capacity,
    /** Dots uploaded so far (0 until a formation arrives). */
    get count() {
      return count;
    },
    initAsync: () => pipelines.compile([seeding, stepping, drawing]),

    /** Uploads a formation: `n` dots, 8 floats each (target xyz, radius, material, delay, seed, 0). */
    upload(data: Float32Array, n: number) {
      count = Math.min(n, capacity);
      root.device.queue.writeBuffer(raw, 0, data.buffer as ArrayBuffer, data.byteOffset, count * 32);
    },

    seed(pass: TgpuComputePass) {
      pass.setPipeline(seeding);
      pass.dispatchWorkgroups(workgroups);
    },

    step(pass: TgpuComputePass) {
      pass.setPipeline(stepping);
      pass.dispatchWorkgroups(workgroups);
    },

    draw(pass: TgpuRenderCommands) {
      if (count === 0) return;
      pass.setPipeline(drawing);
      pass.draw(4, count);
    },

    destroy() {
      dotBuffer.destroy();
      moteBuffer.destroy();
    },
  };
}

export type Particles = ReturnType<typeof createParticles>;
/** Material ids a formation may give its dots (the studio's shaded materials; not neon or cyc). */
export const DOT_MATERIALS = [MAT.ink, MAT.clay, MAT.cobalt, MAT.glaze, MAT.frosted, MAT.plinth, MAT.chrome] as const;
