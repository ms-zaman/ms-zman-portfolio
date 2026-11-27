import { pipelines } from '@typegpu/kit';
import { randf } from '@typegpu/noise';
import {
  d,
  std,
  tgpu,
  type TgpuCommandEncoder,
  type TgpuComputePass,
  type TgpuRoot,
} from 'typegpu';
import { DISH_RADIUS } from './foods.ts';
import { CONFINE } from './agar.ts';
import type { Trail } from './trail.ts';

const WORKGROUP = 64;
/** Initial agent count. */
const SEED = 6144;
/** Fraction of the initial blob's cells occupied. */
const FILL = 0.2;
/** Agents a 3 × 3 neighbourhood holds before growth into it stops. */
const ROOM = 5;
/** Agents in a 3 × 3 neighbourhood that make an agent there leave. */
const CROWD = 30;
/** The chance each step that an agent checks whether it stands in a crowd. */
const THINNING = 0.05;
/** The golden angle prevents agents in the initial blob from lining up. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
/** The share of its usual trail an agent lays when it meets the dish wall. */
const WALL = 0.15;
/** How much an agent's heading wanders each step on its own, in radians either way. */
const WANDER = 0.08;

/**
 * Agent position in trail cells and heading in radians. `awake` is 1 after growth and 0 before
 * it. Food level falls from 1 when fed to 0 when starved.
 */
const Agent = d.struct({ position: d.vec2f, heading: d.f32, awake: d.u32, fed: d.f32 });

/**
 * Maximum agent count, growth limit, sensing, steering and hunger. Angles are in radians and
 * distances in trail cells. Hunger is the food level lost per step.
 */
export const Physarum = d.struct({
  count: d.u32,
  alive: d.u32,
  sensorAngle: d.f32,
  sensorDistance: d.f32,
  turn: d.f32,
  speed: d.f32,
  deposit: d.f32,
  hunger: d.f32,
});

/** No food attraction or hunger. */
const enough = (_uv: d.v2f) => {
  'use gpu';
  return d.vec2f(0, 1);
};

const toward = (angle: number) => {
  'use gpu';
  return d.vec2f(std.cos(angle), std.sin(angle));
};

/**
 * Moves Physarum agents along a trail. Each agent senses ahead, turns toward the strongest
 * trail, moves and deposits more. Agents grow where there is room, forming a network of
 * threads.
 *
 * @param trail The grid for sensing and deposits. Its size sets the sheet size.
 * @param options.food Samples food at grid coordinates from 0 to 1. Returns attraction in `x`
 * and 1 in `y` where an agent can eat. Defaults to no attraction or hunger.
 */
export function createAgents(
  root: TgpuRoot,
  trail: Trail,
  options: { capacity: number; food?: (uv: d.v2f) => d.v2f },
) {
  const { capacity, food = enough } = options;
  const size = trail.size;
  const centre = d.vec2f(size / 2);
  const agents = root.createMutable(d.arrayOf(Agent, capacity));
  const physarum = root.createUniform(Physarum);
  const taken = root.createMutable(d.arrayOf(d.atomic(d.u32), size * size));

  const cellOf = (position: d.v2f) => {
    'use gpu';
    const cell = d.vec2u(position);
    return cell.y * size + cell.x;
  };

  /** Agents live only on the agar, a little inside the dish's glass wall. */
  const rim = (size / 2) * DISH_RADIUS * CONFINE;
  const onSheet = (position: d.v2f) => {
    'use gpu';
    return std.length(position - centre) < rim;
  };

  const enter = (position: d.v2f) => {
    'use gpu';
    if (!onSheet(position)) return false;
    std.atomicAdd(taken.$[cellOf(position)], 1);
    return true;
  };

  const neighbours = (position: d.v2f) => {
    'use gpu';
    let count = d.u32(0);
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        count += std.atomicLoad(taken.$[cellOf(position + d.vec2f(d.f32(x), d.f32(y)))]);
      }
    }
    return count;
  };

  /** Lays agents on a spiral, the first `SEED` awake and the rest asleep, reserved for growth. */
  const scatter = tgpu.computeFn({
    workgroupSize: [WORKGROUP],
    in: { gid: d.builtin.globalInvocationId },
  })(({ gid }) => {
    'use gpu';
    if (gid.x >= physarum.$.count) return;
    randf.seed(d.f32(gid.x));
    const out = d.f32(gid.x) * GOLDEN;
    const position = centre + toward(out) * std.sqrt(d.f32(gid.x) / (Math.PI * FILL));
    const heading = randf.sample() * Math.PI * 2;
    let awake = d.u32(0);
    if (gid.x < SEED && enter(position)) awake = 1;
    agents.$[gid.x] = Agent({ position, heading, awake, fed: 0.5 + 0.5 * randf.sample() });
  });

  /**
   * Samples attraction `distance` cells away at `angle` radians from the heading. Food begins
   * to attract a half-starved agent and attracts it more as hunger grows.
   */
  const sniff = (agent: d.Infer<typeof Agent>, angle: number) => {
    'use gpu';
    const uv = (agent.position + toward(agent.heading + angle) * physarum.$.sensorDistance) / size;
    const hunger = std.saturate(1 - agent.fed * 2);
    return trail.at(uv) + food(uv).x * hunger;
  };

  const move = tgpu.computeFn({
    workgroupSize: [WORKGROUP],
    in: { gid: d.builtin.globalInvocationId },
  })(({ gid }) => {
    'use gpu';
    if (gid.x >= physarum.$.count) return;
    const agent = agents.$[gid.x];

    // A sleeping agent grows ahead of a randomly chosen awake parent if there is room. Its
    // heading changes the random seed between steps while it sleeps
    if (agent.awake === 0) {
      if (gid.x >= physarum.$.alive) return;
      randf.seed2(d.vec2f(d.f32(gid.x), agent.heading));
      agent.heading = randf.sample() * Math.PI * 2;
      const parent = agents.$[d.u32(randf.sample() * d.f32(physarum.$.alive))];
      if (parent.awake === 0) return;
      const heading = parent.heading + (randf.sample() - 0.5) * 2;
      const position = parent.position + toward(heading) * 2;
      if (neighbours(position) < ROOM && enter(position)) {
        // Vary the inherited food level so agents do not all starve at once
        const fed = std.max(parent.fed, randf.sample());
        agents.$[gid.x] = Agent({ position, heading, awake: 1, fed });
      }
      return;
    }
    randf.seed3(d.vec3f(agent.position, d.f32(gid.x)));

    const eats = food(agent.position / size).y > 0.5;
    agent.fed = std.select(agent.fed - physarum.$.hunger, 1, eats);

    // Starved or crowded agents sleep until they can regrow where there is room
    const crowded = randf.sample() < THINNING && neighbours(agent.position) >= CROWD;
    if (agent.fed <= 0 || crowded) {
      std.atomicSub(taken.$[cellOf(agent.position)], 1);
      agent.awake = 0;
      return;
    }

    const angle = physarum.$.sensorAngle;
    const ahead = sniff(agent, d.f32(0));
    const left = sniff(agent, -angle);
    const right = sniff(agent, angle);

    // When both sides beat the forward sample, choose a side at random
    const turn = physarum.$.turn * (0.5 + randf.sample());
    let heading = agent.heading + (randf.sample() - 0.5) * 2 * WANDER;
    if (ahead < left && ahead < right) {
      heading += std.select(-turn, turn, randf.sample() < 0.5);
    } else if (left > ahead && left > right) {
      heading -= turn;
    } else if (right > ahead && right > left) {
      heading += turn;
    }

    // At the dish wall, turn back without moving. Laying only a little trail there keeps the
    // mould from piling up into a ring along the glass
    const next = agent.position + toward(heading) * physarum.$.speed;
    const from = cellOf(agent.position);
    let lay = d.f32(1);
    if (!onSheet(next)) {
      heading += Math.PI * (0.75 + 0.5 * randf.sample());
      lay = WALL;
    } else {
      if (cellOf(next) !== from) {
        std.atomicSub(taken.$[from], 1);
        std.atomicAdd(taken.$[cellOf(next)], 1);
      }
      agent.position = d.vec2f(next);
    }
    agent.heading = heading;
    // Fed agents deposit more, strengthening trails near food and along paths from it
    trail.deposit(
      d.vec2i(agent.position),
      physarum.$.deposit * (0.3 + 1.7 * agent.fed * agent.fed) * lay,
    );
  });

  const scattering = root.createComputePipeline({ compute: scatter });
  const moving = root.createComputePipeline({ compute: move });
  let count = 0;
  const grown = { alive: SEED };

  return {
    initAsync: () => pipelines.compile([scattering, moving]),

    /** Sets the growth limit, sensing, steering and hunger rate. Clamps the count to capacity. */
    set(values: Omit<d.InferInput<typeof Physarum>, 'alive'>) {
      count = Math.min(values.count, capacity);
      grown.alive = Math.min(grown.alive, count);
      physarum.write({ ...values, count, alive: grown.alive });
    },

    /**
     * Limits awake agents by growth age. The initial blob doubles every `doubling` seconds
     * until it reaches the requested count.
     */
    grow(seconds: number, doubling: number) {
      const alive = Math.min(count, Math.floor(SEED * 2 ** (seconds / doubling)));
      if (alive === grown.alive) return;
      grown.alive = alive;
      physarum.patch(grown);
    },

    scatter(encoder: TgpuCommandEncoder) {
      grown.alive = Math.min(SEED, count);
      physarum.patch(grown);
      taken.buffer.clear(encoder);
      const pass = encoder.beginComputePass();
      pass.setPipeline(scattering);
      pass.dispatchWorkgroups(Math.ceil(count / WORKGROUP));
      pass.end();
    },

    move(pass: TgpuComputePass) {
      pass.setPipeline(moving);
      pass.dispatchWorkgroups(Math.ceil(count / WORKGROUP));
    },

    destroy() {
      agents.buffer.destroy();
      taken.buffer.destroy();
    },
  };
}
