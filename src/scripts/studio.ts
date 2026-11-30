// Starts the raymarched studio on canvas.stage, or leaves the page in poster mode.
//
// The posters (<img class="frame-poster">) are the page for most visitors and for PageSpeed: the
// live studio only starts after `load` and an idle callback, and only on a real GPU on a capable
// device. The engine is one dynamic import (src/studio/gpu/mount.ts), so a poster visitor never
// downloads typegpu, the kit or a sculpture. body[data-stage] is 'poster' until the first real
// frame has drawn, then 'live'; any error puts it back to 'poster'.
//
// Motion: the Nav owns the "Pause motion" buttons ([data-stage-toggle], aria-pressed). It sets
// body[data-motion="paused"] and fires window 'studio:motion'; this script follows both and
// freezes the studio's idle motion (the camera still follows scroll). A toggle without the Nav's
// script still works: if a click leaves aria-pressed unchanged, this flips it.
//
// ?studio-capture=<shot> runs the poster capture mode (see src/studio/contract.ts, ENGINE NOTES).
import type { Mounted } from '../studio/gpu/mount';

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

/** Rendered pixels the raymarch starts from, wide and narrow; it adapts to GPU time from there. */
const BUDGET_WIDE = 1_400_000;
const BUDGET_NARROW = 600_000;

let warned = false;
const warn = (error: unknown) => {
  if (warned) return;
  warned = true;
  console.warn('[studio] keeping the posters:', error);
};

/** The hero's entrance (Hero.astro) runs this long from navigation start; the stage never takes over during it. */
const ENTRANCE_MS = 1700;

/** Resolves after `load`, an idle moment and the hero's entrance, so nothing here competes with first paint. */
function settled(): Promise<void> {
  return new Promise((resolve) => {
    const wait = Math.max(0, ENTRANCE_MS - performance.now());
    const done = () => setTimeout(resolve, wait);
    const idle = () =>
      'requestIdleCallback' in window
        ? window.requestIdleCallback(done, { timeout: 2000 })
        : setTimeout(done, 200);
    if (document.readyState === 'complete') idle();
    else window.addEventListener('load', idle, { once: true });
  });
}

/** True only on a device that can run the studio without hurting the page. */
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

const motionPaused = () => document.body.dataset.motion === 'paused';

async function init() {
  const body = document.body;
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.stage');
  body.dataset.stage = 'poster';
  if (!canvas) return;
  const capture = new URLSearchParams(location.search).get('studio-capture');
  await settled();
  if (!(await capable(!!capture))) return;

  let studio: Mounted | undefined;
  let failed = false;
  const fail = (error: unknown) => {
    failed = true;
    body.dataset.stage = 'poster';
    warn(error);
    try {
      studio?.destroy();
    } catch {
      // Already torn down
    }
  };

  try {
    const { mount } = await import('../studio/gpu/mount');
    const narrow = window.innerWidth < 760;
    studio = mount({
      canvas,
      capture,
      maxPixelRatio: narrow ? 2 : 1.5,
      budget: narrow ? BUDGET_NARROW : BUDGET_WIDE,
      onLive: () => {
        if (failed) return;
        body.dataset.stage = 'live';
        window.dispatchEvent(new CustomEvent('studio:ready'));
      },
      onError: fail,
    });
  } catch (error) {
    fail(error);
    return;
  }
  const live = studio;

  // Freeze idle motion while the visitor has paused it (WCAG 2.2.2); stop frames when hidden
  const syncMotion = () => !failed && live.freeze(!capture && motionPaused());
  syncMotion();
  window.addEventListener('studio:motion', syncMotion);
  new MutationObserver(syncMotion).observe(body, { attributes: true, attributeFilter: ['data-motion'] });
  document.querySelectorAll<HTMLButtonElement>('[data-stage-toggle]').forEach((button) => {
    button.addEventListener(
      'click',
      () => {
        const before = button.getAttribute('aria-pressed') === 'true';
        // A task, not a microtask, so the Nav's own listener has had its turn
        setTimeout(() => {
          if ((button.getAttribute('aria-pressed') === 'true') !== before) return;
          const paused = !before;
          document.querySelectorAll('[data-stage-toggle]').forEach((b) => b.setAttribute('aria-pressed', String(paused)));
          if (paused) body.dataset.motion = 'paused';
          else delete body.dataset.motion;
        }, 0);
      },
      { capture: true },
    );
  });
  const visibility = () => {
    if (failed) return;
    if (document.hidden) live.pause();
    else live.resume();
  };
  document.addEventListener('visibilitychange', visibility);
  // Reduced motion switched on mid visit: back to the posters for good
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (query) => {
    if (!query.matches || failed || capture) return;
    failed = true;
    body.dataset.stage = 'poster';
    try {
      live.destroy();
    } catch {
      // Already torn down
    }
  });

  if (import.meta.hot) import.meta.hot.dispose(() => live.destroy());
}

void init().catch(warn);
