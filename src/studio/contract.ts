/**
 * The contract between the page, the renderer and the sculptures. Owned by the
 * lead; the core renderer builder may EXTEND it (never break it) and must keep
 * this comment true, appending an "ENGINE NOTES" section when done.
 *
 * THE MODEL
 * One typegpu-kit program raymarches one signed distance field scene on one
 * fixed full viewport canvas (`canvas.stage` in StudioLayout): an endless
 * cyclorama (floor curving up into the back wall, the page's --studio grey),
 * a large soft key light, soft shadows, ambient occlusion, a neon tube light
 * whose colour follows the section, and one SCULPTURE per section standing on
 * a plinth. The sculptures stand in a row along the world x axis, a fixed
 * spacing apart, in page order.
 *
 * FRAMES
 * Every section holds one empty FRAME element per sculpture:
 *   <div class="frame" data-shot="<shot id>" style="aspect-ratio: ...">
 * The renderer reads the frame's rect on screen every frame (only the one or
 * two frames near the viewport) and composes the shot so the sculpture sits
 * centred in that rect and fills it (off axis projection: shift the principal
 * point to the frame centre, set the focal length from the frame height and
 * the sculpture's bounding radius). The DOM therefore decides the composition
 * at every width; text never needs to know where the sculpture is.
 *
 * CAMERA
 * The camera holds one frame at a time, glued to it as the page scrolls, and
 * cuts to the next once the reader's place passes the middle between them
 * (gpu/mount.ts, 2026-11-30: the old sideways dolly left the arriving frame
 * empty, then swept its piece in from the edge and let it lag). The held frame
 * carries [data-live]; every other frame shows its poster. Each
 * shot may also define its own camera yaw/pitch/distance and a slow idle
 * turntable. The cursor nudges the key light and the camera a little.
 *
 * SCULPTURES
 * A sculpture is a 'use gpu' distance function in its OWN local space
 * (origin at the plinth top centre, y up, metres, fits inside `radius`),
 * returning distance and a material id, plus static metadata. The renderer
 * places it at its slot along x, evaluates it only when the ray is near its
 * bounding sphere, and shades by material.
 */

/** Every shot on the page, in page order (= order along the world x axis). */
export const SHOT_IDS = [
  'hero',                // a composition that introduces the studio and the work
  'case-hermizon',       // the four case studies, one sculpture each
  'case-shopcurator',
  'case-schedulepress',
  'case-wpdeveloper',
  'craft',               // four smaller builds
  'expertise',           // six methods
  'experience',          // three roles
  'lab',                 // the notebook: experiments
  'process',             // four steps, a gate
  'contact',             // a light that answers
] as const;
export type ShotId = (typeof SHOT_IDS)[number];

/**
 * Shared materials. A sculpture returns one of these ids; the renderer owns
 * the shading. Extend the list in the renderer, never renumber.
 */
export const MATERIALS = {
  plinth: 0,         // matte warm white plaster
  clay: 1,           // unglazed terracotta, rough
  cobalt: 2,         // glossy cobalt glaze, sharp highlight, slight clearcoat
  chrome: 3,         // mirror metal reflecting the studio (cyclorama + lights)
  glaze: 4,          // glossy off white ceramic
  frosted: 5,        // frosted glass look (bright, soft, faintly translucent)
  neon: 6,           // emissive in the section's neon colour
  ink: 7,            // satin near black
} as const;
export type MaterialId = (typeof MATERIALS)[keyof typeof MATERIALS];

/** Static description of a sculpture, read on the CPU. */
export interface SculptureInfo {
  id: ShotId;
  /** Bounding radius in metres around the local origin lifted by `centreY`. */
  radius: number;
  /** Height of the bounding sphere's centre above the plinth top, metres. */
  centreY: number;
  /** Plinth size (width, height, depth) in metres; [0,0,0] for no plinth. */
  plinth: [number, number, number];
  /** Neon tube colour for this shot, sRGB hex. */
  neon: number;
  /** Optional camera framing: yaw and pitch in radians, idle turntable speed in radians per second. */
  view?: { yaw?: number; pitch?: number; spin?: number };
  /**
   * Optional (added by the renderer): the shot's neon tube light, in the sculpture's local space
   * (origin at the plinth top centre; the tube does not turn with the turntable). Omitted, the
   * renderer hangs a horizontal tube behind and a little above the piece. `visible: false` keeps
   * the light (it still tints nearby surfaces) without drawing a tube, for a sculpture whose own
   * neon parts are the light, as the contact ring is; `from` = `to` then makes it a point light.
   */
  tube?: {
    from: [number, number, number];
    to: [number, number, number];
    /** Tube radius in metres. Default 0.016. */
    radius?: number;
    visible?: boolean;
    /** Light strength multiplier. Default 1. */
    strength?: number;
  };
  /**
   * Optional (added for wide, low pieces): a tighter framing box than the bounding sphere gives.
   * `top` is the height of the piece's top above the plinth top and `halfWidth` its half width
   * along x, metres. The camera frames the floor up to `top` (and the tube) and `halfWidth`
   * across; the sphere still bounds the field. Omitted, the sphere's top and radius are used.
   */
  frame?: {
    top?: number;
    halfWidth?: number;
    /**
     * Optional (added for rows on phones): when the frame is so much narrower than the piece that
     * the piece would shrink to a strip, the camera moves in (up to twice as close) and dollies
     * along the row from its left end to its right end as the frame crosses the screen.
     */
    pan?: boolean;
  };
}

/**
 * A particle cloud (added by the renderer): a formation of dots that stands in a shot alongside
 * (or instead of) its distance function, as the hero's portrait does. A sculpture module may
 * `export const cloud: CloudSpec`; the renderer builds its dots once on the CPU, uploads them
 * and runs the particle pass while that shot's frame is near. One cloud per page for now.
 */
export interface CloudSpec {
  id: ShotId;
  /**
   * Builds up to `count` dots. Returns `data`, 8 floats per dot: target x, y, z in the
   * sculpture's local space (metres, origin at the plinth top centre, y up, within the bounding
   * sphere), radius in metres, a MATERIALS id (ink, clay, cobalt, glaze, frosted, plinth or
   * chrome), the arrival delay in seconds (when the dot starts its flight to its target), a
   * random seed 0..1, and 0. `count` is how many dots `data` holds (at most the `count` asked).
   */
  build(count: number): Promise<CloudDots>;
}
export interface CloudDots {
  data: Float32Array;
  count: number;
}

/**
 * How a sculpture module looks (TypeScript shape; the distance function's exact
 * TypeGPU signature is fixed by the renderer builder in ENGINE NOTES):
 *
 *   export const info: SculptureInfo = { ... };
 *   export const sdf = (p: d.v3f, t: number) => { 'use gpu'; ...; return d.vec2f(distance, material); };
 *
 * `t` is time in seconds, for gentle motion only (a slow spin, a pulse).
 * Keep each distance function cheap: a handful of primitives and smooth unions
 * from @typegpu/sdf; no loops over more than ~24 items.
 */

/*
 * ENGINE NOTES (renderer builder)
 *
 * FILES
 *   src/scripts/studio.ts       the gate: after `load` + idle; poster mode for reduced motion,
 *                               Save Data, deviceMemory < 4, hardwareConcurrency < 4, no
 *                               navigator.gpu, or a null/fallback adapter. Then one dynamic
 *                               import of gpu/mount.ts (a separate chunk poster visitors never
 *                               fetch). body[data-stage] = 'poster' | 'live' (live after the
 *                               first real frames drew; back to poster on any error, with one
 *                               console.warn). Pauses while the tab is hidden. Follows the Nav's
 *                               body[data-motion="paused"] / 'studio:motion' and freezes idle
 *                               motion (turntables, sways, pulses, cursor drift); the camera still
 *                               follows scroll, and a frozen, settled studio draws nothing.
 *   src/studio/registry.ts      the lineup: registered sculptures, placeholders for the rest.
 *   src/studio/gpu/mount.ts     hosts the scene, tracks the frames, the cursor, the pulse.
 *   src/studio/gpu/director.ts  the camera (CPU): composing a shot into a frame, the transition.
 *   src/studio/gpu/scene.ts     passes: cove pass, raymarch, bloom, final, FXAA.
 *   src/studio/gpu/field.ts     the distance field, the exact cyclorama, the exact tubes.
 *   src/studio/gpu/shade.ts     light and materials, the tracer.
 *   src/studio/gpu/layout.ts    where each slot's plinth, sculpture and tube stand.
 *   src/studio/gpu/kit.ts       helpers for sculptors: pick, rotX/rotY/rotZ, pulse.
 *   src/studio/gpu/particles.ts the particle pass: a point cloud composited with the raymarch.
 *   src/studio/clouds/*.ts      formations: CPU code that turns a source (the portrait photo)
 *                               into dots for the particle pass.
 *
 * THE SDF SIGNATURE (exact)
 *   export const sdf = (p: d.v3f, t: number) => { 'use gpu'; ...; return d.vec2f(distance, material); };
 *   `p` is in the sculpture's local space: metres, y up, origin at the plinth top centre (the
 *   floor when plinth is [0,0,0]), already turned by the turntable (info.view.spin * time), so
 *   do not spin it yourself. `t` is seconds (frozen while motion is paused). Return the signed
 *   distance in x and a MATERIALS id in y (as a float: `MATERIALS.cobalt`). Keep the distance
 *   a true lower bound (scale it down if you deform space); the march under relaxes by 0.92.
 *   Everything must fit inside the bounding sphere (info.centreY, info.radius) at every `t`:
 *   outside it the engine answers with the sphere's distance, so anything beyond is CLIPPED.
 *   Combine parts with `pick(a, b)` from gpu/kit.ts (nearer wins, material kept) or opSmoothUnion
 *   on the x parts. Optional: `pulse.$` (gpu/kit.ts) is the decaying contact pulse, 0..3.
 *   Use @typegpu/sdf primitives (sdSphere, sdRoundedBox3d, sdTorus (in xz), sdCapsule,
 *   sdCappedCylinder (y axis), sdBox3d ...). Pass floats as floats: d.f32(1), not 1, when it
 *   matters for types.
 *
 * ADDING A SCULPTURE
 *   1. src/studio/sculptures/<shot>.ts exports `info: SculptureInfo` (id = the shot id) and `sdf`.
 *   2. In src/studio/registry.ts add `import * as <name> from './sculptures/<shot>.ts';` under
 *      "SCULPTOR IMPORTS" and append `<name>,` to SCULPTURES. Nothing else; the field is composed
 *      when the shader is built and each distinct sdf is compiled in once.
 *   Plinth: info.plinth [w, h, d] metres, a matte plaster box from the floor. Keep plinths low
 *   (0.2 to 0.6 m): the camera frames the floor up to the top of the piece, so a tall plinth
 *   shrinks the sculpture. Neon: the tube takes the section's --neon read from the page (info.neon
 *   is the fallback). info.tube (optional, added by the renderer) moves the tube or turns it into
 *   a hidden light; see SculptureInfo.
 *
 * MATERIALS (the renderer's shading per id; 8 = cyc, 9 = glass and 10 = ghost are the renderer's own)
 *   plinth: warm plaster, matte. clay: rough terracotta with light wrap. cobalt and glaze:
 *   coloured body + clearcoat reflecting the studio and the softbox. chrome: a real mirror (one
 *   reflected ray, traced through the same field, then the studio and lights). frosted: bright,
 *   wrapped light with the cove showing through the rim. neon: emissive in the section's colour
 *   (brightened by the pulse; the only thing that blooms). ink: satin near black.
 *   ghost (MAT.ghost from gpu/schema.ts): a shadow proxy that is never drawn. Camera rays and
 *   mirrors step through it; to the key light it is a veil (GHOST_SHADOW of the light passes), and
 *   it barely occludes. It gives a particle cloud a soft cast shadow and contact shade. Build it as
 *   a thin slab (half thickness ~0.02 m) the shape of the cloud's silhouette, lifted ~0.02 m off
 *   the plinth: the march crosses a ghost in steps no longer than 0.02 m, so it cannot land inside
 *   a plinth that close under it.
 *
 * FRAMES AND CAMERA (director.ts)
 *   Each .frame[data-shot] is measured (live rects for frames near the viewport, every frame,
 *   so sticky frames work; full re-measure on resize, ResizeObserver and every 700 ms). The
 *   camera frames the box from the floor to the top of the piece (and the tube) into FILL 84% of
 *   the frame's height (or 90% of its width when narrower), with an off axis lens whose principal
 *   point is the frame's centre: the piece is glued to its frame, even part off screen, so it
 *   never sits under text. Off centre frames get a little parallax (seen slightly from above or
 *   the side). A piece with info.frame.pan, in a frame far narrower than it (its width fit under
 *   PAN_BELOW of its height fit), is shot up to PAN_ZOOM times closer while the camera slides along
 *   x from the row's left end to its right end as the frame rises through the viewport, so a row
 *   of forms on a phone reads a few at a time instead of as a strip. Between consecutive frames A and B the camera holds A until its bottom rises past
 *   24% of the viewport and has B once B's top reaches 62%; in between it dollies along x (pieces
 *   leave and enter sideways) and the lens moves from A's frame to B's. Close frames share a
 *   220 px window. The reader's place eases at 7.5/s and snaps when within 0.0004: it settles in
 *   well under a second with no drift. The cursor turns the key light by up to ~2.3 degrees and
 *   orbits the camera ~1 degree. With no frame on screen the camera keeps the last shot, whose
 *   piece then sits off screen with its frame: the visible studio is empty cyclorama.
 *
 * RENDERING (scene.ts)
 *   1. Cove pass at 0.5 of the march's resolution: key light shadow (48 step soft shadow) and
 *      contact occlusion where the camera ray meets the cyclorama (rg16float).
 *   2. Raymarch into rgba16float at the RENDER SCALE: the cyclorama is intersected exactly (floor
 *      plane, wall plane, quarter cylinder); only rays crossing an active plinth's box or a
 *      sculpture's bounding sphere march (110 steps max); tubes are intersected exactly. Pieces
 *      get normals, 5 tap occlusion and a 32 step soft shadow; chrome traces one bounce.
 *      The march also writes the first hit's distance into a depth24plus target (distance /
 *      DEPTH_FAR, 60 m; the open front writes 1) for the particle pass.
 *   2b. The PARTICLE PASS (particles.ts), only while the cloud's shot is near: a compute step
 *      (or the seed kernel) then an instanced draw of camera facing discs into the same HDR target,
 *      loaded, straight alpha blended, depth tested (no depth write) against the march's depth,
 *      so the floor, the plinth and the pieces occlude the dots correctly. Each disc is shaded as a
 *      tiny sphere of its material by the same shadeSurface as the pieces (key, bounce, tube spill,
 *      clearcoat), with a little contact shade for dots low in the cloud. Discs never draw smaller
 *      than about a rendered pixel, with a one pixel soft edge.
 *   3. Bloom (neon only, chroma keyed), final pass (tone: identity up to 0.8, then a soft shoulder,
 *      so the empty cove encodes to exactly #dfe0e4; a whisper of grain; no vignette) into rgba8,
 *      then FXAA, which also upscales to the canvas.
 *   The cove is flood lit to the page grey (STUDIO_LINEAR); measured on screenshots the empty
 *   studio reads (223,224,228) +-1 against the page's (223,224,228).
 *   RENDER SCALE: aims for 1.4 MP rendered on wide screens and 0.6 MP under 760 px (canvas pixel
 *   ratio capped at 1.5 wide, 2 narrow), capped at 1; it then follows the frame pace (late frames
 *   against the fastest pace seen: x0.86, steady: x1.04, never under 0.4). GPU timestamps are
 *   not used for this: at 60 Hz the GPU clocks down and they read 2 to 3 times high.
 *   TIMINGS (Apple M2, Chrome, 1440x900 at scale 1 = 1.3 MP): about 2.2 ms a frame of real GPU
 *   throughput (unpaced, ~450 frames/s, CPU bound); timestamps at 60 Hz read 4 to 7 ms. An
 *   integrated laptop GPU at a third of that speed lands near 6 ms at 1.3 MP, with the adaptive
 *   scale as the safety net. CPU per frame ~0.2 ms.
 *   SHAPE THAT MATTERS: the field loops over the 1 to 3 active slots (view.lo..hi) reading the
 *   slot table, and dispatches to each DISTINCT sdf with an unrolled `if`. An earlier chain of
 *   one function per slot cost twice the frame time. Keep sculpture code lean.
 *
 * PARTICLE CLOUDS (particles.ts, mount.ts; the hero's portrait is the one on the page)
 *   A cloud is a FORMATION of dots standing in a shot, next to (or instead of) its distance
 *   function. Data: DOTS (from the formation, uploaded once: home position in the sculpture's
 *   local space, radius, material, arrival delay, seed) and MOTES (position and velocity, on the
 *   GPU only). Each frame a compute step springs every mote toward its GOAL: its home, breathing
 *   (a slow swell about the chest) and swaying (a slow yaw), plus a tiny drift of its own, pushed
 *   aside by the cursor (dropped onto the cloud's plane z = 0 through the camera) within
 *   REPEL_RADIUS. Dots wait where they were seeded until their delay, then fly in: the spring is a
 *   little under critical and settles in about a second, so with SCATTER 0.8 m and delays spread
 *   over ~1.2 s the portrait is whole in about two seconds. The cloud's clock (Cloud.time) runs
 *   with the studio's: it stops while motion is paused (the step is skipped, so the cloud freezes
 *   exactly) and while no frame is near; while the cloud's own frame is not near the viewport the
 *   pass does not run at all. In capture mode the dots are seeded AT REST (spread 0) and never
 *   stepped: the poster shows the settled portrait at time 0, and html[data-studio-captured]
 *   waits for the cloud to be uploaded first. Counts: DOTS_WIDE 30k, DOTS_NARROW 18k (under 760 px),
 *   DOTS_CAPTURE 34k (mount.ts). Cost on an M2 at 1440x900: the particle pass is inside the same
 *   frame budget (GPU timestamps ~7 ms at 60 Hz, which read 2 to 3 times high; the adaptive scale
 *   stays at 1).
 *
 * ADDING A PARTICLE FORMATION
 *   1. src/studio/clouds/<name>.ts exports a `CloudSpec` (contract.ts): `id` = the shot, and
 *      `build(count)` resolving to `{ data, count }`, `data` 8 floats per dot: home x, y, z in the
 *      sculpture's local space (metres, origin at the plinth top centre, y up; keep it inside
 *      info.centreY/info.radius so the camera frames it and the march evaluates the slot), radius
 *      in metres, a MATERIALS id (ink, clay, cobalt, glaze, frosted, plinth or chrome; never
 *      neon), the arrival delay in seconds, a random seed 0..1, and 0. Build it from anything
 *      (an image via a 2D canvas, text, a function); it runs once, behind the capability gate,
 *      after the shader compiled. Choose materials that read on the pale grey: ink, clay and
 *      cobalt carry the form; glaze only for highlights, never the whole silhouette.
 *   2. The shot's sculpture module (src/studio/sculptures/<shot>.ts) adds `export const cloud =
 *      <formation>;` and gives the cloud a GHOST in its `sdf` (see MATERIALS) so it casts a
 *      shadow; a plinth from info.plinth as usual. Nothing else: mount.ts finds the first
 *      registered sculpture with a `cloud` and runs it. ONE cloud per page for now (one dot
 *      table); a second formation means a cloud per slot in particles.ts and mount.ts.
 *   3. Re render that shot's poster (CAPTURE MODE below): the capture seeds the dots at rest.
 *
 * DEV
 *   ?studio-stats   overlay with GPU timestamps, render size and scale (dev server only).
 *   ?studio-scale=0.6  pins the render scale (dev only). window.__studio.stats in dev.
 *
 * CAPTURE MODE (posters)
 *   /?studio-capture=<shot> (any page with that frame). Skips the comfort checks (needs a real
 *   GPU only), hides everything but the canvas, pins that frame fixed in the middle of the
 *   viewport at its own aspect ratio (as large as fits), holds the camera on it at time 0 (no
 *   turntable, sway or cursor), renders at scale 1 with a pixel ratio cap of 2, and sets
 *   <html data-studio-captured="ready"> about 1.2 s after the first frames. Screenshot then, at a
 *   viewport of the poster's aspect (e.g. 800x1000 for a 4:5 frame; deviceScaleFactor 2 for
 *   crisp posters), crop nothing: the edges are the page grey. Encode to
 *   public/studio/posters/<shot>.avif.
 */
