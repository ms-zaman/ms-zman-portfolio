# Atelier (branch exp/atelier)

The sixth concept is a synthesis. Five homepage concepts were built and compared side by side
(Night Harbour on main, Zine, Culture, Assembly, Studio). This branch starts from Studio and
brings in the strongest moment of each of the other four, re made in the Studio's own idiom.

## The curation (chosen visually, 2026-11-26)

| From | What was best | How it lives in the Atelier |
|---|---|---|
| **Studio** (base) | The world: pale grey cyclorama, one key light, real objects on plinths, Instrument Serif voice, cobalt and clay, a neon per section. The most refined surface of the five and the only one that reads as a single room. | Kept whole: layout, type, tokens, renderer, the case sculptures, expertise shelf, record slabs, process arches, contact sphere. |
| **Assembly** | The portrait: his face assembled live from particles. The most human moment of all five heroes. | The hero becomes a subject in the studio. A particle portrait stands under the key light on the set (same canvas, a particle pass composited with the raymarch). The four miniature still life pieces leave the hero; the cases introduce their own sculptures. |
| **Night Harbour** | The departures board: split flap rows, every release dated and linked, a live Dhaka clock, the honest last row "IN DESIGN". The single best data object of the five. | The Shipped section becomes the board, hung on the studio wall as a dark ink object in the pale room. Flap mechanics, clock and data ported; restyled to the Studio tokens. The Bengali word beside the title was removed (2026-11-27). The seven column sculpture retires. |
| **Culture** | The living dish: a Physarum slime mould growing paths between labelled food sources. Unlike anything else on the web. | The Notebook section's experiments grow in a petri dish on the studio bench. Food sources are the six notebook entries. Agar and mould recoloured to the Studio palette (frosted grey agar, cobalt to violet mould under the violet neon). Own small typegpu program inside the frame, mounted only when near and capable, with a poster fallback. The frosted flask retires. |
| **Zine** | Personality: the hand. Grease marks, stamps, "tear here", honest stamps like SHIPPED and IN DESIGN, the route with annotated milestones. | In a photographer's studio the hand is the china marker on a contact sheet. The case screenshots become contact sheet strips with grease pencil marks (a circle around the chosen frame, a tick, a short note in the margin). Status stamps (SHIPPED, APPROVED, IN DESIGN) appear as inked rubber stamps where a status is stated. One hand voice, used sparingly. |

What was deliberately not taken: Assembly's abstract formations (river, orbits, constellations: striking but they read as a demo next to real objects), Zine's riso colour field (fights the single light), Harbour's navy sea (one room, one ground), Culture's bench grid.

## Rules that still apply

- Visible copy: no punctuation dashes and no compound word hyphens. Only true ranges keep an en dash.
- `src/components/studio/content.ts` is the only fact source. No invented facts or numbers.
- Hermizon is "Client project" only. SchedulePress MCP was taken from an internal branch to release, never "built". The SchedulePress dashboard is not shipped (it is the IN DESIGN row). AI is neither sold nor disclaimed. 40+ packs developed and 500+ packs exported stay distinct. Public name "Sharfuzzaman".
- Every GPU program loads behind the capability gate by dynamic import; poster visitors fetch no GPU code. Posters are rendered from the same programs.
- Dev server for this worktree: http://localhost:4344/

## Design system (2026-11-27)

One system for every page: the home page and the reading room (blog, posts, 404) share
`src/styles/studio.css`. Component styles stay scoped in their `.astro` files and use these
tokens; the reading room's styles are in `src/styles/studio-reading.css`.

| Group | Tokens | Use |
|---|---|---|
| Ground | `--studio`, `--studio-2` (lifted paper), `--studio-3` (recessed, fields, inline code) | The room. One ground everywhere. |
| Ink | `--ink` (text, and the ground of the dark objects), `--ink-2` (body secondary), `--ink-3` (labels only) | All three pass 4.5:1 on `--studio`. |
| Lines | `--line` (hairline), `--line-2` (stronger rule, section seams) | Structure comes from rules, not boxes. |
| Accent | `--cobalt` (links, focus), `--clay` (the hand: marks and stamps only) | Never a third accent. |
| Neon | `--neon-pink / cyan / lime / amber / violet`, `--neon` set per section | Decorative only, never text on the pale ground. The reading room is violet. |
| Type | `--f-display` (Instrument Serif; italics are the voice), `--f-sans`, `--f-mono` (Geist Mono: flaps, code, dates) | |
| Scale | `--step-4` hero · `--step-3` section heads · `--step-2` item titles · `--step-1` ledes · `--step-0` body · `--step--1` supporting · `--step--2` metadata | `.label` is the uppercase technical label. |
| Corners | `--radius-xs` prints · `--radius-sm` rows · `--radius-md` paper · `--radius` objects · `--radius-pill` | |
| Shadow | `--shadow-paper` (a sheet on the wall), `--shadow-object` (something hung off it) | Only these two. |
| Motion | `--ease`, `--t-fast` (pointer feedback), `--t-med` (state change), `--t-slow` (a block arriving) | Everything stops under `prefers-reduced-motion`; live scenes also obey the Nav's Pause motion. |

Shared pieces: `.wrap`, `.room` + `.room-head` (number, title, note, lede), `.frame` (a sculpture's
slot and poster), `.btn` / `.btn.primary`, `.link`, `.tag`, `.label`, `.settle` (reveal, script in
`src/scripts/settle.ts`), `Stamp.astro`, `Mark.astro`. Dark ink objects in the pale room: the
departures board, the contact sheet strip and its viewer, code blocks.

Older hard coded sizes inside the section components (0.72rem labels, 0.74rem captions) match
`.label` and `--step--2`; they have not all been rewritten to the tokens yet.

## Entrance (2026-11-27)

The hero owns the page's one entrance (Hero.astro, about 1.3 s, CSS only): the headline's lines
rise from their baselines, the plate comes into focus, the shelf rule draws under it and the band
arrives. The live GPU studio never takes over during it (`ENTRANCE_MS` in src/scripts/studio.ts),
waits until the portrait cloud is built, and seeds the dots at rest (`SCATTER = 0` in
src/studio/gpu/mount.ts), so the face already seen on the poster is not taken apart again. At the
handover the canvas fades in under the posters first, then the posters fade (studio.css).

## shadcn/ui (2026-11-30)

shadcn/ui is set up beside the studio, not over it.

- Stack: Tailwind v4 through `@tailwindcss/vite`, React 19, Radix primitives (`radix-ui`), `lucide-react` icons, `tw-animate-css`. Config in `components.json` (style new-york, aliases `@/components/ui`, `@/lib/utils`); `@/*` maps to `src/*` in `tsconfig.json`.
- `src/styles/ui.css` holds Tailwind and the shadcn theme. No preflight: studio.css keeps the base styles, and a small reset applies only to shadcn's `[data-slot]` elements. Tailwind scans only `src/components/**/*.tsx`, so class names in the `.astro` files never turn into utilities.
- Theme: the shadcn tokens point at the studio tokens (background studio grey, primary ink, ring cobalt, destructive clay, Instrument Sans, radius 6/10/14/18 px). The studio's own `--radius` is untouched.
- Cost: ui.css is not loaded by the layouts. Import `@/styles/ui.css` in the page or component that uses shadcn, so pages without it stay exactly as light as before (home and blog verified byte for byte).
- Components: `src/components/ui/button.tsx` so far. Add more with `npx shadcn@latest add <name>` (needs ui.shadcn.com reachable; run it on your own terminal).
