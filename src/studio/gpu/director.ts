/**
 * The camera, worked out on the CPU from where the FRAME elements are on screen. No DOM access:
 * mount.ts measures and calls in.
 *
 * COMPOSING ONE SHOT
 * The camera looks at the centre of the slot's framed box (floor to the top of the piece) from
 * `DISTANCE` box heights away, with an off axis lens: the principal point is the frame's centre
 * on screen and the focal length makes the box fill FILL of the frame's height (or of its width,
 * when the frame is narrow). The piece therefore sits in its frame wherever the frame is, even
 * part off screen. A frame low on the screen is seen a little from above, one to the side a
 * little from that side, like an object behind a window.
 *
 * BETWEEN TWO SHOTS
 * For consecutive frames A (above) and B, `progress` runs 0 to 1 while A leaves (its bottom rises
 * past LEAVE of the viewport) and B arrives (its top rises to ARRIVE): A is held, glued to its
 * frame, until it has mostly gone; B is glued to its frame once it is well in. Frames too close
 * for that share a short window around the moment the gap between them crosses the middle. Over
 * the progress the camera dollies along x from A's slot to B's, and the lens follows A's frame,
 * then B's; the sculptures leave and enter sideways. Summed over all pairs this is one number,
 * the reader's place in the studio.
 *
 * mount.ts no longer plays this transition (2026-11-30): it holds the shot nearest the reader's
 * place and cuts at the middle, while the other frames show their posters. `progress` still
 * decides where the middle is; `blend` is kept for a future transition that happens off screen.
 */
import type { Placed, Vec3 } from './layout.ts';
import { SPACING } from './schema.ts';

/** The framed box fills this much of its frame's height. */
const FILL = 0.84;
const FILL_WIDTH = 0.9;
/** Camera distance in box heights: a long lens, like a product photographer's. */
const DISTANCE = 3.3;
/** Default downward look, radians. */
const PITCH = 0.085;
/** Look from above / from the side by up to half of these as the frame sits off centre. */
const PARALLAX_PITCH = 0.1;
const PARALLAX_YAW = 0.12;
/** Where A has left and B has arrived, as fractions of the viewport height. */
const LEAVE = 0.24;
const ARRIVE = 0.62;
/** The shortest transition window, px of scroll. */
const MIN_WINDOW = 220;
/** Rows on narrow frames (info.frame.pan): pan when the width fit is under this share of the height fit, moving in at most this much. */
const PAN_BELOW = 0.75;
const PAN_ZOOM = 2;

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Pose {
  x: number;
  y: number;
  distance: number;
  focal: number;
  yaw: number;
  pitch: number;
  cx: number;
  cy: number;
}

export interface Camera {
  origin: Vec3;
  right: Vec3;
  up: Vec3;
  forward: Vec3;
  focal: number;
  principal: [number, number];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};
const band = (lo: number, hi: number, x: number) => smooth((x - lo) / (hi - lo));

/** The shot for `slot` composed into `rect` (viewport CSS px) on a `vw` x `vh` screen. */
export function compose(slot: Placed, rect: Rect, vw: number, vh: number): Pose {
  const span = Math.max(slot.frameTop, 0.2);
  const distance = span * DISTANCE;
  const fh = (FILL * Math.max(rect.height, 1) * distance) / span;
  const fw = (FILL_WIDTH * Math.max(rect.width, 1) * distance) / (2 * Math.max(slot.frameHalfWidth, 0.05));
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const v = slot.info.view;
  let focal = Math.min(fh, fw);
  let x = slot.x;
  if (slot.info.frame?.pan && fw < fh * PAN_BELOW) {
    // Closer, and a dolly along the row as the frame rises from low on the screen to high on it
    focal = Math.min(fh, fw * PAN_ZOOM);
    const reach = slot.frameHalfWidth * (1 - fw / focal);
    const t = Math.min(1, Math.max(0, (vh * 0.8 - cy) / (vh * 0.6)));
    x += (t * 2 - 1) * reach;
  }
  return {
    x,
    y: span / 2,
    distance,
    focal,
    yaw: (v?.yaw ?? 0) + (cx / Math.max(vw, 1) - 0.5) * PARALLAX_YAW,
    pitch: (v?.pitch ?? PITCH) + (Math.min(Math.max(cy / Math.max(vh, 1), -0.5), 1.5) - 0.5) * PARALLAX_PITCH,
    cx,
    cy,
  };
}

/** Eases from pose `a` to `b` by `e` (0..1, already eased). */
export function blend(a: Pose, b: Pose, e: number): Pose {
  const lens = band(0.32, 0.68, e);
  return {
    x: lerp(a.x, b.x, e),
    y: lerp(a.y, b.y, e),
    distance: lerp(a.distance, b.distance, e),
    focal: lerp(a.focal, b.focal, e),
    yaw: lerp(a.yaw, b.yaw, e),
    pitch: lerp(a.pitch, b.pitch, e),
    cx: lerp(a.cx, b.cx, lens),
    cy: lerp(a.cy, b.cy, lens),
  };
}

/**
 * How far the camera is from A to B (0..1) for frame rects `a` above `b`, in viewport px.
 * Monotonic in scroll for ordinary frames; a sticky frame holds it while it sticks.
 */
export function progress(a: Rect, b: Rect, vh: number): number {
  const aBottom = a.top + a.height;
  const leave = LEAVE * vh;
  const arrive = ARRIVE * vh;
  const gone = leave - aBottom; // > 0 once A has mostly left
  const due = b.top - arrive; // > 0 until B has arrived
  if (b.top - aBottom >= arrive - leave + MIN_WINDOW) {
    if (gone <= 0) return 0;
    if (due <= 0) return 1;
    return gone / (gone + due);
  }
  // Close frames: a short window around the moment the gap's middle crosses the screen's middle
  const mid = (aBottom + b.top) / 2;
  return clamp01((vh * 0.5 + MIN_WINDOW / 2 - mid) / MIN_WINDOW);
}

/** Pitch and yaw nudges (radians) turn the camera about the shot's centre. */
export function camera(pose: Pose, nudgeYaw: number, nudgePitch: number): Camera {
  const yaw = pose.yaw + nudgeYaw;
  const pitch = pose.pitch + nudgePitch;
  const cp = Math.cos(pitch);
  const forward: Vec3 = [Math.sin(yaw) * cp, -Math.sin(pitch), -Math.cos(yaw) * cp];
  const right: Vec3 = [Math.cos(yaw), 0, Math.sin(yaw)];
  const up: Vec3 = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const origin: Vec3 = [
    pose.x - forward[0] * pose.distance,
    pose.y - forward[1] * pose.distance,
    -forward[2] * pose.distance,
  ];
  return { origin, right, up, forward, focal: pose.focal, principal: [pose.cx, pose.cy] };
}

/** The slots worth evaluating for a camera at world `x`: those whose pieces can be on screen. */
export function activeSlots(x: number, count: number): [number, number] {
  const reach = SPACING * 0.62;
  const lo = Math.max(0, Math.ceil((x - reach) / SPACING));
  const hi = Math.min(count - 1, Math.floor((x + reach) / SPACING));
  return hi < lo ? [Math.min(count - 1, Math.max(0, Math.round(x / SPACING))), Math.min(count - 1, Math.max(0, Math.round(x / SPACING)))] : [lo, hi];
}
