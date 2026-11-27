// Mounts the Notebook's slime mould dish (src/studio/dish/*) into the [data-dish] element inside
// the 'lab' frame, behind the same gate as the studio itself.
//
// The frame's poster is the dish for most visitors and for PageSpeed: the live mould only starts
// after `load` and an idle callback, once the frame is within about one and a half viewports, and
// only on a real GPU on a capable device. The GPU code is one dynamic import (src/studio/dish/
// mount.ts), so a poster visitor never downloads it. On success the element gets
// data-state="live" once the first frame has drawn, and a `dish:ready` event; anything else
// leaves data-state="poster". Before it is shown the culture is grown off screen (the scene's
// warm up: a burst of simulation steps over the first frames), so the live dish takes over from
// the poster as a grown network, not as a seed that regrows. It stops simulating while off screen,
// while the tab is hidden, and while the Nav's body[data-motion="paused"] is set (the Nav's
// "Pause motion" is the dish's pause too; it has no button of its own).
//
// ?studio-capture=lab runs the poster capture: the dish claims the capture from the studio's
// mount.ts (html[data-studio-capture-hold]), grows the culture for a fixed number of steps and
// then, once the studio behind it is live too, sets html[data-studio-captured="ready"].
//
// The capability check is a copy of capable() in src/scripts/studio.ts (not exported there; a
// change to one should be made to both).
//
// Nothing from src/studio/dish is imported statically: the food list (which pulls in content.ts)
// comes in with the mount, after the gate, so a poster visitor fetches none of it.
import type { HostedDish } from '../studio/dish/mount';

/** The adapter fields that say it is a software rasteriser: `info.isFallbackAdapter`, or the older top level flag. */
interface Adapter {
  info?: { isFallbackAdapter?: boolean };
  isFallbackAdapter?: boolean;
}
interface Nav {
  connection?: { saveData?: boolean };
  deviceMemory?: number;
  hardwareConcurrency?: number;
  gpu?: { requestAdapter(): Promise<Adapter | null> };
}

/** Where crumbs from the feed button may land, in dish radii, and how far from any food. */
const FEED_FROM = 0.18;
const FEED_TO = 0.78;
const FEED_GAP = 0.17;
/** How far ahead of the viewport the dish starts loading. */
const NEAR = '150% 0px 150% 0px';

const CAPTURE = new URLSearchParams(location.search).get('studio-capture') === 'lab';
// Claim the capture right away, before the studio's first frame could mark it ready
if (CAPTURE) document.documentElement.dataset.studioCaptureHold = 'lab';

let warned = false;
const warn = (error: unknown) => {
  if (warned) return;
  warned = true;
  console.warn('[dish] keeping the poster:', error);
};

/** Resolves after `load`, then an idle moment, so nothing here competes with first paint. */
function settled(): Promise<void> {
  return new Promise((resolve) => {
    const idle = () =>
      'requestIdleCallback' in window
        ? window.requestIdleCallback(() => resolve(), { timeout: 2000 })
        : setTimeout(resolve, 200);
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  });
}

/** Resolves once `el` is within about one and a half viewports, so the chunks and compiles wait for the reader. */
function near(el: Element): Promise<void> {
  return new Promise((resolve) => {
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        io.disconnect();
        resolve();
      },
      { rootMargin: NEAR },
    );
    io.observe(el);
  });
}

/** True only on a device that can run the mould without hurting the page (same rules as studio.ts). */
async function capable(capture: boolean): Promise<boolean> {
  const nav = navigator as unknown as Nav;
  // A poster capture only needs a real GPU; the comfort checks are for visitors
  if (!capture) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    if (nav.connection?.saveData) return false;
    if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
    if (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency < 4) return false;
  }
  if (!nav.gpu) return false;
  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) return false;
    // A fallback adapter is a software rasteriser (and what PageSpeed's headless Chrome has)
    if (adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter) return false;
  } catch {
    return false;
  }
  return true;
}

/** A random point inside the dish ring, in dish coordinates, clear of every food. */
function feedPoint(taken: [number, number][]): [number, number] {
  let best: [number, number] = [0, 0];
  let bestGap = -1;
  for (let i = 0; i < 24; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(FEED_FROM ** 2 + Math.random() * (FEED_TO ** 2 - FEED_FROM ** 2));
    const point: [number, number] = [Math.cos(angle) * r, Math.sin(angle) * r];
    const gap = Math.min(...taken.map(([x, y]) => Math.hypot(point[0] - x, point[1] - y)));
    if (gap >= FEED_GAP) return point;
    if (gap > bestGap) [best, bestGap] = [point, gap];
  }
  return best;
}

const motionPaused = () => document.body.dataset.motion === 'paused';

/**
 * Capture: marks the page ready once the studio behind the dish has drawn and faded in too (its
 * own 1.2 s wait), or after a generous timeout if the studio never comes.
 */
function markCaptured() {
  let done = false;
  const ready = () => {
    if (done) return;
    done = true;
    document.documentElement.dataset.studioCaptured = 'ready';
  };
  const afterStage = () => window.setTimeout(ready, 1300);
  if (document.body.dataset.stage === 'live') afterStage();
  else window.addEventListener('studio:ready', afterStage, { once: true });
  window.setTimeout(ready, 10_000);
}

async function start(el: HTMLElement) {
  const canvas = el.querySelector<HTMLCanvasElement>('canvas.dish-canvas');
  const frame = el.closest<HTMLElement>('.frame') ?? el;
  const feed = document.querySelector<HTMLButtonElement>('[data-dish-feed]');
  el.dataset.state = 'poster';
  if (!canvas) return;
  await settled();
  // Fetch nothing and compile nothing until the reader is near the dish
  if (!CAPTURE) await near(frame);
  if (!(await capable(CAPTURE))) return;

  let hosted: HostedDish | undefined;
  let failed = false;
  const fail = (error: unknown) => {
    failed = true;
    el.dataset.state = 'poster';
    warn(error);
    try {
      hosted?.destroy();
    } catch {
      // Already torn down
    }
  };

  let foods: Awaited<typeof import('../studio/dish/foods')>['foods'];
  let dishRadius = 1;
  try {
    const [{ mount }, laid] = await Promise.all([import('../studio/dish/mount'), import('../studio/dish/foods')]);
    foods = laid.foods;
    dishRadius = laid.DISH_RADIUS;
    let drawn = 0;
    const narrow = matchMedia('(max-width: 760px)').matches;
    hosted = mount(canvas, {
      maxPixelRatio: CAPTURE ? 2 : narrow ? 1 : 1.5,
      // A lighter culture on a small screen, for battery and input latency
      count: narrow && !CAPTURE ? 50_000 : 110_000,
      grid: narrow && !CAPTURE ? 768 : 1024,
      capture: CAPTURE,
      onFrame: (grown) => {
        drawn++;
        if (import.meta.env.DEV && drawn === 1) (window as unknown as { __dish: unknown }).__dish = { get frames() { return drawn; } };
        // Shown once the culture has grown (the warm up) and that frame has been presented
        if (failed || !grown || el.dataset.state === 'live' || drawn < 2) return;
        el.dataset.state = 'live';
        el.dispatchEvent(new CustomEvent('dish:ready', { bubbles: true }));
      },
      onCaptured: markCaptured,
      onError: fail,
    });
  } catch (error) {
    fail(error);
    return;
  }
  const dish = hosted;

  // Run only while the dish is on screen, the tab is visible and motion is not paused
  let onScreen = true;
  const sync = () => {
    if (failed) return;
    if (CAPTURE || (onScreen && !document.hidden && !motionPaused())) dish.resume();
    else dish.pause();
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    sync();
  }).observe(frame);
  document.addEventListener('visibilitychange', sync);
  window.addEventListener('studio:motion', sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-motion'] });
  // Reduced motion switched on mid visit: back to the poster for good
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (query) => {
    if (!query.matches || failed || CAPTURE) return;
    fail('reduced motion');
  });

  const press = (x: number, y: number) =>
    dish.send(({ scene }) => {
      scene.pointing.press(x, y);
    });

  el.addEventListener('pointerdown', (event) => {
    if (el.dataset.state !== 'live' || event.button !== 0 || CAPTURE) return;
    // Labels over the dish keep their own clicks
    if ((event.target as Element).closest('a, button')) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    press((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height);
  });

  /** Dish coordinates (unit rim, y down) to the scene's 0 to 1 press coordinates. */
  const pressAt = ([x, y]: [number, number]) => [0.5 + x * dishRadius * 0.5, 0.5 + y * dishRadius * 0.5];
  const fed: [number, number][] = foods.map((food) => food.at);
  feed?.addEventListener('click', () => {
    if (el.dataset.state !== 'live') return;
    const point = feedPoint(fed);
    fed.push(point);
    if (fed.length > foods.length + 12) fed.splice(foods.length, 1);
    const [x, y] = pressAt(point);
    press(x, y);
  });

  if (import.meta.hot) import.meta.hot.dispose(() => dish.destroy());
}

async function init() {
  const el = document.querySelector<HTMLElement>('[data-dish]');
  if (!el) return;
  await start(el);
}

void init().catch(warn);
