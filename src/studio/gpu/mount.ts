/**
 * The one module the page loads, on demand, to start the studio (src/scripts/studio.ts imports it
 * after the capability gate). Everything GPU and every sculpture sits behind this dynamic import,
 * so poster visitors never fetch them.
 *
 * It hosts the scene on canvas.stage, tracks every `.frame[data-shot]`, and once a frame tells
 * the scene where the camera is (director.ts), what the slots are doing and how the light falls.
 * It also runs the poster capture mode (?studio-capture=<shot>, see contract.ts ENGINE NOTES).
 */
import * as web from '@typegpu/kit/web';
import { d } from 'typegpu';
import { SHOT_IDS, type ShotId } from '../contract.ts';
import { LINEUP } from '../registry.ts';
import { activeSlots, camera, compose, progress, type Pose, type Rect } from './director.ts';
import { place, type Placed, type Vec3 } from './layout.ts';
import { createScene, type CloudFrame, type Pilot, type PilotFrame, type SceneOptions, type StudioScene } from './scene.ts';
import { SLOTS, type SlotValue } from './schema.ts';

export interface MountOptions {
  readonly canvas: HTMLCanvasElement;
  /** A shot id to capture as a poster, or null. */
  readonly capture: string | null;
  readonly maxPixelRatio: number;
  /** Rendered pixels the raymarch aims for (the scale adapts to GPU time from there). */
  readonly budget: number;
  /** Runs once, after the first frame drew. */
  readonly onLive: () => void;
  /** Receives the first error, after which the studio stops. */
  readonly onError: (error: unknown) => void;
}

export interface Mounted {
  /** Stops frames (hidden tab). */
  pause(): void;
  resume(): void;
  /** Freezes idle motion (turntables, the ring's sway, pulses, cursor drift); the camera still follows scroll. */
  freeze(on: boolean): void;
  readonly scene: StudioScene | undefined;
  destroy(): void;
}

interface Tracked {
  el: HTMLElement;
  slot: Placed;
  /** Rect in page px (at the last full measure) and in viewport px (this frame). */
  page: Rect;
  rect: Rect;
  neon: Vec3;
}

/**
 * The camera never dollies between pieces on screen: it holds one frame (glued to it, no easing,
 * so the piece never lags or slides inside its frame) and cuts to the next once the reader's place
 * passes the middle between them. The frame it holds carries [data-live]; every other frame shows
 * its poster, so no frame is ever an empty wall and no piece ever sweeps in from the side.
 * HOLD widens the switch point either way so a reader resting on the middle does not flicker.
 */
const HOLD = 0.08;
/** The key light's direction, toward the light: up, left and in front of the pieces. */
const KEY: Vec3 = [-0.5, 1.25, 0.5];
/** Cursor nudges, radians: the key light and the camera. */
const NUDGE_KEY = 0.04;
const NUDGE_CAMERA = 0.018;
/** Contact pulse: the strongest it stacks to and how fast it fades (1/s). */
const PULSE_MAX = 3;
const PULSE_DECAY = 2.4;
/** Dots in the particle cloud on wide and narrow screens, and for a poster capture. */
const DOTS_WIDE = 30_000;
const DOTS_NARROW = 18_000;
const DOTS_CAPTURE = 34_000;
/**
 * How far from their targets the dots start, metres. 0: the cloud is seeded AT REST. The live
 * studio takes over from the posters only after the hero's entrance, so by then the reader has
 * already seen the assembled face on the poster; scattering it and flying it back in read as the
 * page breaking and starting over. The dots still breathe and answer the cursor.
 */
const SCATTER = 0;

const CAPTURE_STYLE = `
html[data-studio-capture], html[data-studio-capture] body { overflow: hidden !important; height: 100% !important; scroll-behavior: auto !important; }
html[data-studio-capture] body > :not(.stage) { visibility: hidden !important; }
html[data-studio-capture] body * { transform: none !important; translate: none !important; filter: none !important; contain: none !important; content-visibility: visible !important; animation: none !important; transition: none !important; }
html[data-studio-capture] .frame[data-capture] {
  visibility: visible !important; position: fixed !important; z-index: 5 !important; margin: 0 !important;
  left: 50% !important; top: 50% !important; translate: -50% -50% !important;
  width: min(100vw, calc(100vh * var(--capture-aspect))) !important; height: auto !important; max-width: none !important;
  aspect-ratio: var(--capture-aspect) !important; background: none !important; border: 0 !important;
}
html[data-studio-capture] .frame[data-capture] > * { visibility: hidden !important; }
`;

function enterCapture(id: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(`.frame[data-shot="${CSS.escape(id)}"]`);
  if (!el) return null;
  const box = el.getBoundingClientRect();
  const aspect = box.width > 0 && box.height > 0 ? box.width / box.height : 1;
  el.style.setProperty('--capture-aspect', String(aspect));
  el.dataset.capture = '';
  const style = document.createElement('style');
  style.dataset.studioCapture = '';
  style.textContent = CAPTURE_STYLE;
  document.head.append(style);
  document.documentElement.dataset.studioCapture = id;
  window.scrollTo(0, 0);
  return el;
}

/** The frame's --neon (the section's tube colour) in linear light, or null. */
function neonOf(el: HTMLElement): Vec3 | null {
  const value = getComputedStyle(el).getPropertyValue('--neon').trim();
  let rgb = -1;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
  const fn = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(value);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join('') : hex[1];
    rgb = parseInt(h, 16);
  } else if (fn) {
    rgb = (+fn[1] << 16) | (+fn[2] << 8) | +fn[3];
  }
  if (rgb < 0) return null;
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [lin((rgb >> 16) & 255), lin((rgb >> 8) & 255), lin(rgb & 255)];
}

const normalize = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function mount(options: MountOptions): Mounted {
  const { canvas, capture, onLive, onError } = options;
  const captured = capture ? enterCapture(capture) : null;
  const placed = LINEUP.map((s, k) => place(k, s.info));
  const tracked: Tracked[] = [];
  let scene: StudioScene | undefined;
  let destroyed = false;
  let live = false;
  let frozen = false;
  // The particle cloud: the first sculpture that exports one (the hero's portrait)
  const cloudSlot = LINEUP.findIndex((s) => s.cloud);
  const cloudSpec = cloudSlot >= 0 ? LINEUP[cloudSlot].cloud : undefined;
  const cloudCaptured = !!captured && !!cloudSpec && captured.dataset.shot === cloudSpec.id;
  let cloudReady = false;
  /** The cloud's build has finished, well or badly; the studio does not go live before this. */
  let cloudSettled = !cloudSpec;
  /** scene.drawn when the cloud was uploaded: going live waits for two frames drawn with it. */
  let cloudDrawnAt = 0;
  let cloudTime = 0;
  let cloudSeed: number | null = null;
  /** The capture's "ready" mark, held until the cloud has been uploaded and seeded. */
  let captureReady: (() => void) | undefined;
  /** No frame near the viewport (reading long text, the footer): idle motion holds, so a settled studio draws nothing. */
  let offscreen = false;
  const visible = new Set<Element>();
  const sight =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver(
          (entries) => {
            for (const e of entries) {
              if (e.isIntersecting) visible.add(e.target);
              else visible.delete(e.target);
            }
            offscreen = visible.size === 0;
          },
          { rootMargin: '120px 0px' },
        );
  let time = 0;
  let liveAt = -1; // index into `tracked` of the frame the camera holds
  let liveEl: HTMLElement | null = null;
  let pulse = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0, px: 0, py: 0, on: false };
  let scale = 0.7;
  let scaleTouched = false;
  // Dev only: ?studio-scale=<0..1> pins the render scale, to measure frame cost against it
  const pinned = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('studio-scale')) : 0;
  let scaleMax = 1;
  const screen = { width: canvas.clientWidth || innerWidth, height: canvas.clientHeight || innerHeight };
  const cleanups: (() => void)[] = [];
  const listen = (target: Window | Document, type: string, fn: (event: Event) => void, opts: AddEventListenerOptions = { passive: true }) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };

  // ---- Frames ----
  const discover = () => {
    const seen = new Set<ShotId>();
    const els = [...document.querySelectorAll<HTMLElement>('.frame[data-shot]')];
    const next: Tracked[] = [];
    for (const el of els) {
      const id = el.dataset.shot as ShotId;
      const k = SHOT_IDS.indexOf(id);
      if (k < 0 || seen.has(id)) continue;
      if (captured && el !== captured) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 2 || box.height < 2) continue;
      seen.add(id);
      const prev = tracked.find((t) => t.el === el);
      next.push(prev ?? { el, slot: placed[k], page: { left: 0, top: 0, width: 0, height: 0 }, rect: { left: 0, top: 0, width: 0, height: 0 }, neon: placed[k].neon });
    }
    for (const t of tracked) if (!next.includes(t)) { sight?.unobserve(t.el); visible.delete(t.el); }
    for (const t of next) if (!tracked.includes(t)) sight?.observe(t.el);
    tracked.length = 0;
    tracked.push(...next);
  };

  const measure = () => {
    if (destroyed) return;
    discover();
    screen.width = canvas.clientWidth || innerWidth;
    screen.height = canvas.clientHeight || innerHeight;
    for (const t of tracked) {
      const box = t.el.getBoundingClientRect();
      t.rect = { left: box.left, top: box.top, width: box.width, height: box.height };
      t.page = { left: box.left + scrollX, top: box.top + scrollY, width: box.width, height: box.height };
      t.neon = neonOf(t.el) ?? t.slot.neon;
    }
    const pixels = Math.max(screen.width * screen.height * Math.min(devicePixelRatio || 1, options.maxPixelRatio), 1);
    scaleMax = captured ? 1 : Math.min(1, Math.sqrt(options.budget / pixels));
    if (!scaleTouched) scale = scaleMax;
    scale = pinned > 0 ? Math.min(1, pinned) : Math.min(scale, scaleMax);
  };
  let measureTimer = 0;
  const remeasure = () => {
    clearTimeout(measureTimer);
    measureTimer = window.setTimeout(measure, 100);
  };
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(remeasure);
  observer?.observe(document.body);
  cleanups.push(() => observer?.disconnect());
  cleanups.push(() => sight?.disconnect());

  /** Viewport rects for this frame: live for frames near the screen, from the cache for the rest. */
  const readRects = (current: number) => {
    const y = scrollY;
    const vh = screen.height;
    tracked.forEach((t, i) => {
      const near = (t.page.top + t.page.height > y - vh * 1.5 && t.page.top < y + vh * 2.5) || Math.abs(i - current) <= 1;
      if (near) {
        const box = t.el.getBoundingClientRect();
        t.rect = { left: box.left, top: box.top, width: box.width, height: box.height };
      } else {
        t.rect = { left: t.page.left - scrollX, top: t.page.top - y, width: t.page.width, height: t.page.height };
      }
    });
  };

  /** The reader's place in the studio for the current rects: frame index plus progress to the next. */
  const placeNow = () => {
    let sum = 0;
    for (let i = 0; i + 1 < tracked.length; i++) sum += progress(tracked[i].rect, tracked[i + 1].rect, screen.height);
    return sum;
  };

  // ---- Pilot ----
  let last = '';
  // Each distinct distance function once, as the field numbers them (field.ts `sculpt`)
  const sdfs: unknown[] = [];
  const kinds = LINEUP.map((s) => {
    let j = sdfs.indexOf(s.sdf);
    if (j < 0) j = sdfs.push(s.sdf) - 1;
    return j;
  });
  const slotValues: SlotValue[] = placed.map((p, k) => ({
    reach: d.vec4f(p.reach[0], p.reach[1], p.reach[2], p.reachRadius),
    plinth: d.vec4f(p.plinthHalf[0], p.plinthHalf[1], p.plinthHalf[2], p.plinthTop),
    bound: d.vec4f(p.bound[0], p.bound[1], p.bound[2], p.radius),
    tubeA: d.vec4f(p.tubeA[0], p.tubeA[1], p.tubeA[2], p.tubeRadius),
    tubeB: d.vec4f(p.tubeB[0], p.tubeB[1], p.tubeB[2], p.tubeLight),
    misc: d.vec4f(0, kinds[k], p.x, 0),
  }));
  while (slotValues.length < SLOTS) {
    const far = d.vec4f(0, -100, 0, 0);
    slotValues.push({ reach: far, plinth: d.vec4f(), bound: far, tubeA: far, tubeB: far, misc: d.vec4f() });
  }
  let slotsSent = false;

  const pilot: Pilot = {
    update(dt): PilotFrame | null {
      if (destroyed) return null;
      const step = Math.min(dt, 0.1);
      const idle = frozen || offscreen;
      if (!idle && !captured) time += step;
      pulse *= Math.exp(-step * PULSE_DECAY);
      if (pulse < 0.002) pulse = 0;

      const vw = screen.width;
      const vh = screen.height;
      let pose: Pose;
      let neon: Vec3;
      if (!tracked.length) {
        const s = placed[0];
        pose = compose(s, { left: vw * 0.25, top: vh * 0.2, width: vw * 0.5, height: vh * 0.6 }, vw, vh);
        neon = s.neon;
      } else {
        readRects(Math.max(0, liveAt));
        const target = captured ? 0 : placeNow();
        // Cut, with a little hold either side of the middle so resting there never flickers
        if (liveAt < 0 || liveAt >= tracked.length) liveAt = Math.round(target);
        else if (target > liveAt + 0.5 + HOLD || target < liveAt - 0.5 - HOLD) liveAt = Math.round(target);
        liveAt = Math.min(Math.max(liveAt, 0), tracked.length - 1);
        const a = tracked[liveAt];
        if (a.el !== liveEl) {
          liveEl?.removeAttribute('data-live');
          a.el.setAttribute('data-live', '');
          liveEl = a.el;
        }
        pose = compose(a.slot, a.rect, vw, vh);
        neon = a.neon;
      }

      // The cursor: eased, and still while frozen
      const ease = 1 - Math.exp(-step * 3);
      pointer.x += ((idle || captured ? 0 : pointer.tx) - pointer.x) * ease;
      pointer.y += ((idle || captured ? 0 : pointer.ty) - pointer.y) * ease;
      const cam = camera(pose, pointer.x * NUDGE_CAMERA, pointer.y * NUDGE_CAMERA * 0.6);
      const ky = pointer.x * NUDGE_KEY;
      const kp = -pointer.y * NUDGE_KEY * 0.7;
      const [kx0, ky0, kz0] = normalize(KEY);
      const kx1 = kx0 * Math.cos(ky) + kz0 * Math.sin(ky);
      const kz1 = -kx0 * Math.sin(ky) + kz0 * Math.cos(ky);
      const key = normalize([kx1, ky0 + kp, kz1]);
      const [lo, hi] = activeSlots(pose.x, placed.length);

      for (let k = 0; k < placed.length; k++) {
        slotValues[k].misc = d.vec4f((placed[k].info.view?.spin ?? 0) * time, kinds[k], placed[k].x, 0);
      }

      // The particle cloud: only while its shot's frame is near the screen. Its clock runs with
      // the studio's (held while frozen or off screen, and at 0 for a capture); the cursor is
      // dropped onto the cloud's plane (z = 0) through the camera.
      let cloudFrame: CloudFrame | null = null;
      if (cloudSpec && cloudReady) {
        const slot = placed[cloudSlot];
        const t = tracked.find((x) => x.slot === slot);
        const near = captured
          ? cloudCaptured
          : !!t && cloudSlot >= lo && cloudSlot <= hi && t.rect.top < vh * 1.6 && t.rect.top + t.rect.height > -vh * 0.6;
        if (near) {
          const stepping = !idle && !captured;
          if (stepping) cloudTime += step;
          const cursor: Vec3 = [slot.x, slot.plinthTop + 0.5, 0];
          let cursorOn = false;
          if (stepping && pointer.on) {
            const dx = pointer.px - cam.principal[0];
            const dy = cam.principal[1] - pointer.py;
            const dir: Vec3 = [0, 1, 2].map((c) => cam.forward[c] * cam.focal + cam.right[c] * dx + cam.up[c] * dy) as Vec3;
            if (dir[2] < -1e-6) {
              const along = -cam.origin[2] / dir[2];
              cursor[0] = cam.origin[0] + dir[0] * along;
              cursor[1] = cam.origin[1] + dir[1] * along;
              cursor[2] = 0;
              cursorOn = true;
            }
          }
          cloudFrame = {
            origin: [slot.x, slot.plinthTop, 0],
            time: cloudTime,
            dt: stepping ? step : 0,
            cursor,
            cursorOn,
            seed: cloudSeed,
          };
          cloudSeed = null;
        }
      }

      const signature = [cam.origin, cam.forward, [cam.focal, ...cam.principal, pulse, time, vw, vh, lo, hi], cloudFrame ? [cloudTime, ...cloudFrame.cursor, cloudFrame.dt] : []]
        .flat()
        .map((v) => v.toFixed(4))
        .join(',');
      const moving = signature !== last || !slotsSent || cloudFrame?.seed != null;
      last = signature;
      const slots = moving ? slotValues : null;
      slotsSent = true;

      return {
        view: {
          origin: d.vec3f(...cam.origin),
          focal: cam.focal,
          right: d.vec3f(...cam.right),
          up: d.vec3f(...cam.up),
          time,
          forward: d.vec3f(...cam.forward),
          pulse,
          key: d.vec3f(...key),
          neon: d.vec3f(...neon),
          principal: d.vec2f(...cam.principal),
          viewport: d.vec2f(vw, vh),
          lo,
          hi,
        },
        slots,
        moving,
        cloud: cloudFrame,
      };
    },
  };

  /** Builds the cloud's formation on the CPU and uploads it; the dots are then seeded on the next near frame. */
  const buildCloud = async (stage: StudioScene) => {
    if (!cloudSpec) return;
    const narrow = screen.width < 760;
    const want = Math.min(stage.cloud.capacity, captured ? DOTS_CAPTURE : narrow ? DOTS_NARROW : DOTS_WIDE);
    try {
      const dots = await cloudSpec.build(want);
      if (destroyed) return;
      stage.cloud.upload(dots.data, dots.count);
      cloudSeed = captured ? 0 : SCATTER;
      cloudTime = 0;
      cloudReady = true;
      cloudDrawnAt = stage.drawn;
    } catch (error) {
      console.warn('[studio] the particle cloud stays off:', error);
    } finally {
      cloudSettled = true;
      captureReady?.();
      captureReady = undefined;
    }
  };

  // ---- Adaptive render scale: keep the GPU comfortably inside a 60 Hz frame ----
  // GPU timestamps read high at 60 Hz (the GPU clocks down between frames), so the frame pace is
  // the signal: when frames come late against the fastest pace seen, draw fewer pixels; when they
  // are steady, creep back up toward the budget.
  const dts: number[] = [];
  let pace = Infinity;
  const adapt = (_s: StudioScene, dt: number) => {
    if (pinned > 0) {
      scale = Math.min(1, pinned);
      scaleTouched = true;
      return;
    }
    if (captured || dt <= 0) return;
    dts.push(dt);
    if (dts.length < 40) return;
    const sorted = [...dts].sort((x, y) => x - y);
    dts.length = 0;
    const median = sorted[sorted.length >> 1];
    pace = Math.min(pace, median);
    let next = scale;
    if (median > pace * 1.3 && median > 0.0185) next = scale * 0.86;
    else if (median < pace * 1.08) next = scale * 1.04;
    next = Math.min(scaleMax, Math.max(0.4, next));
    if (Math.abs(next - scale) > 0.005) {
      scale = next;
      scaleTouched = true;
    }
  };

  const narrowStart = screen.width < 760;
  const sceneOptions: SceneOptions = {
    lineup: LINEUP,
    pilot,
    scale: () => scale,
    dots: cloudSpec ? (captured ? DOTS_CAPTURE : narrowStart ? DOTS_NARROW : DOTS_WIDE) : 0,
  };
  const hosted = web.host(createScene, sceneOptions, {
    canvas,
    alphaMode: 'opaque',
    maxPixelRatio: captured ? 2 : options.maxPixelRatio,
    optionalFeatures: ['timestamp-query'],
    attach: (stage) => {
      scene = stage.scene;
      measure();
      void buildCloud(stage.scene);
      if (import.meta.env.DEV) (window as unknown as { __studio: unknown }).__studio = { stats: stage.scene.stats, get scale() { return scale; } };
    },
    onFrame: (stage, frame) => {
      if (destroyed) return;
      adapt(stage.scene, frame.dt);
      // Not live until the portrait is in its frames too: going live without it showed an empty
      // plinth where the poster had shown his face.
      if (live || stage.scene.drawn < 2 || !cloudSettled) return;
      if (cloudReady && stage.scene.drawn < cloudDrawnAt + 2) return;
      live = true;
      onLive();
      if (captured) {
        // A frame with its own GPU program (the Notebook's dish, src/scripts/studio-dish.ts) claims the
        // capture by setting html[data-studio-capture-hold]; it then marks ready itself, after the studio
        if (document.documentElement.dataset.studioCaptureHold !== undefined) return;
        const mark = () =>
          window.setTimeout(() => {
            document.documentElement.dataset.studioCaptured = 'ready';
          }, 1200);
        // A capture of the cloud's own shot waits for the cloud to be uploaded and seeded first
        if (cloudCaptured && !cloudReady) captureReady = mark;
        else mark();
      }
    },
    onError: (error) => {
      if (destroyed) return;
      onError(error);
    },
  });

  // ---- Page events ----
  listen(window, 'resize', () => {
    screen.width = canvas.clientWidth || innerWidth;
    screen.height = canvas.clientHeight || innerHeight;
    remeasure();
  });
  // Layout that moves without resizing anything (a .settle slide, a late font) is caught here,
  // but only around scrolling: a still page is not re-measured (ResizeObserver covers the rest)
  let dirty = 2;
  listen(window, 'scroll', () => {
    dirty = 2;
  });
  const tick = window.setInterval(() => {
    if (document.hidden || dirty <= 0) return;
    dirty--;
    measure();
  }, 700);
  cleanups.push(() => clearInterval(tick));

  listen(window, 'pointermove', (event) => {
    const e = event as PointerEvent;
    if (e.pointerType !== 'mouse') return;
    pointer.tx = (e.clientX / Math.max(screen.width, 1) - 0.5) * 2;
    pointer.ty = (e.clientY / Math.max(screen.height, 1) - 0.5) * 2;
    pointer.px = e.clientX;
    pointer.py = e.clientY;
    pointer.on = true;
  });
  listen(document, 'mouseleave', () => {
    pointer.tx = 0;
    pointer.ty = 0;
    pointer.on = false;
  });

  listen(window, 'studio:pulse', (event) => {
    if (frozen) return;
    const detail = (event as CustomEvent<{ strength?: number }>).detail;
    const strength = Number.isFinite(detail?.strength) ? Math.min(3, Math.max(0, detail!.strength!)) : 1;
    pulse = Math.min(PULSE_MAX, pulse + strength * 0.6);
  });

  if (import.meta.env.DEV && new URLSearchParams(location.search).has('studio-stats')) {
    const box = document.createElement('pre');
    box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:99;margin:0;padding:6px 8px;font:11px/1.3 ui-monospace,monospace;background:#000c;color:#fff;border-radius:6px;pointer-events:none';
    document.body.append(box);
    const show = window.setInterval(() => {
      const s = scene?.stats;
      if (!s) return;
      box.textContent = `gpu ${s.gpu?.toFixed(2) ?? '-'} ms  march ${s.march?.toFixed(2) ?? '-'} ms\ncpu ${s.cpu.toFixed(2)} ms  ${s.width}x${s.height} (${(s.scale * 100).toFixed(0)}%)`;
    }, 500);
    cleanups.push(() => {
      clearInterval(show);
      box.remove();
    });
  }

  return {
    get scene() {
      return scene;
    },
    pause: () => hosted.pause(),
    resume: () => hosted.resume(),
    freeze(on: boolean) {
      frozen = on;
      if (on) pulse = 0;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(measureTimer);
      for (const fn of cleanups) fn();
      liveEl?.removeAttribute('data-live');
      liveEl = null;
      hosted.destroy();
    },
  };
}
