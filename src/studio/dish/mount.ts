/**
 * The one module the page loads, on demand, to start the Notebook's dish: it hosts the scene on
 * the dish canvas inside the 'lab' frame. Everything GPU for the dish sits behind this dynamic
 * import (src/scripts/studio-dish.ts imports it after the capability gate), so visitors who keep
 * the poster never fetch it. The dish is its own typegpu-kit host beside the studio's
 * (src/studio/gpu/mount.ts); the two share nothing but the page.
 */
import * as web from '@typegpu/kit/web';
import { createScene, type SceneOptions } from './scene.ts';

export type Dish = Awaited<ReturnType<typeof createScene>>;
export type HostedDish = ReturnType<typeof web.host<SceneOptions, Dish>>;

export interface MountOptions {
  readonly maxPixelRatio: number;
  /** Agent count. Default 110,000. */
  readonly count?: number;
  /** Trail grid cells along each side, a multiple of 16. Default 1024. */
  readonly grid?: number;
  /** Poster capture mode (?studio-capture=lab): fixed steps, then `onCaptured`. */
  readonly capture?: boolean;
  /** Runs after every drawn frame; `grown` is true once the culture has warmed up and may be shown. */
  readonly onFrame: (grown: boolean) => void;
  /** Capture mode: runs once, when the culture has grown enough for the poster. */
  readonly onCaptured?: () => void;
  /** Receives the first error, after which the frames stop. */
  readonly onError: (error: unknown) => void;
}

export function mount(canvas: HTMLCanvasElement, options: MountOptions): HostedDish {
  let told = false;
  return web.host(
    createScene,
    { count: options.count ?? 110_000, grid: options.grid ?? 1024, capture: options.capture ?? false },
    {
      canvas,
      alphaMode: 'premultiplied',
      maxPixelRatio: options.maxPixelRatio,
      onFrame: (stage) => {
        options.onFrame(stage.scene.grown);
        if (told || !stage.scene.captured) return;
        told = true;
        options.onCaptured?.();
      },
      onError: options.onError,
    },
  );
}
