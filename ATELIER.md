# Atelier (branch exp/atelier)

The sixth concept is a synthesis. Five homepage concepts were built and compared side by side
(Night Harbour on main, Zine, Culture, Assembly, Studio). This branch starts from Studio and
brings in the strongest moment of each of the other four, re made in the Studio's own idiom.

## The curation (chosen visually, 2026-11-26)

| From | What was best | How it lives in the Atelier |
|---|---|---|
| **Studio** (base) | The world: pale grey cyclorama, one key light, real objects on plinths, Instrument Serif voice, cobalt and clay, a neon per section. The most refined surface of the five and the only one that reads as a single room. | Kept whole: layout, type, tokens, renderer, the case sculptures, expertise shelf, record slabs, process arches, contact sphere. |
| **Assembly** | The portrait: his face assembled live from particles. The most human moment of all five heroes. | The hero becomes a subject in the studio. A particle portrait stands under the key light on the set (same canvas, a particle pass composited with the raymarch). The four miniature still life pieces leave the hero; the cases introduce their own sculptures. |
| **Night Harbour** | The departures board: split flap rows, every release dated and linked, a live Dhaka clock, Bengali প্রস্থান, the honest last row "IN DESIGN". The single best data object of the five. | The Shipped section becomes the board, hung on the studio wall as a dark ink object in the pale room. Flap mechanics, clock and data ported; restyled to the Studio tokens. The seven column sculpture retires. |
| **Culture** | The living dish: a Physarum slime mould growing paths between labelled food sources. Unlike anything else on the web. | The Notebook section's experiments grow in a petri dish on the studio bench. Food sources are the six notebook entries. Agar and mould recoloured to the Studio palette (frosted grey agar, cobalt to violet mould under the violet neon). Own small typegpu program inside the frame, mounted only when near and capable, with a poster fallback. The frosted flask retires. |
| **Zine** | Personality: the hand. Grease marks, stamps, "tear here", honest stamps like SHIPPED and IN DESIGN, the route with annotated milestones. | In a photographer's studio the hand is the china marker on a contact sheet. The case screenshots become contact sheet strips with grease pencil marks (a circle around the chosen frame, a tick, a short note in the margin). Status stamps (SHIPPED, APPROVED, IN DESIGN) appear as inked rubber stamps where a status is stated. One hand voice, used sparingly. |

What was deliberately not taken: Assembly's abstract formations (river, orbits, constellations: striking but they read as a demo next to real objects), Zine's riso colour field (fights the single light), Harbour's navy sea (one room, one ground), Culture's bench grid.

## Rules that still apply

- Visible copy: no punctuation dashes and no compound word hyphens. Only true ranges keep an en dash.
- `src/components/studio/content.ts` is the only fact source. No invented facts or numbers.
- Hermizon is "Client project" only. SchedulePress MCP was taken from an internal branch to release, never "built". The SchedulePress dashboard is not shipped (it is the IN DESIGN row). AI is neither sold nor disclaimed. 40+ packs developed and 500+ packs exported stay distinct. Public name "Sharfuzzaman".
- Every GPU program loads behind the capability gate by dynamic import; poster visitors fetch no GPU code. Posters are rendered from the same programs.
- Dev server for this worktree: http://localhost:4344/
