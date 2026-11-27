/**
 * The registered sculptures, one per shot. Any shot without an entry here stands in with the
 * placeholder (a glazed cube balanced on a black sphere), so the page always has a full studio.
 *
 * ADDING A SCULPTURE (see contract.ts, ENGINE NOTES, for the full contract):
 *   1. Write src/studio/sculptures/<shot>.ts exporting `info: SculptureInfo` (with `id` = the
 *      shot id) and `sdf = (p: d.v3f, t: number) => { 'use gpu'; ...; return d.vec2f(dist, mat); }`.
 *   2. Import it below as a namespace and append it to SCULPTURES. Order does not matter; each
 *      sculpture stands at its shot's place in SHOT_IDS. One entry per shot id.
 */
import type { d } from 'typegpu';
import { SHOT_IDS, type CloudSpec, type SculptureInfo, type ShotId } from './contract.ts';
import * as placeholder from './sculptures/placeholder.ts';
// ---- SCULPTOR IMPORTS: add one line per sculpture below ----
import * as contact from './sculptures/contact.ts';
import * as craft from './sculptures/craft.ts';
import * as lab from './sculptures/lab.ts';
import * as experience from './sculptures/experience.ts';
import * as expertise from './sculptures/expertise.ts';
import * as protocol from './sculptures/process.ts';
import * as hero from './sculptures/hero.ts';
import * as cases from './sculptures/cases.ts';
// ---- end of sculptor imports ----

/** A sculpture's distance function: local point (metres, y up, origin on the plinth top) and time in seconds, to (distance, material id). */
export type SculptureSdf = (p: d.v3f, t: number) => d.v2f;

export interface Sculpture {
  readonly info: SculptureInfo;
  readonly sdf: SculptureSdf;
  /** Optional: a particle cloud standing in this shot (see CloudSpec in contract.ts). */
  readonly cloud?: CloudSpec;
}

/* ======================== SCULPTURES: APPEND YOUR ENTRY ======================== */
export const SCULPTURES: readonly Sculpture[] = [
  lab,
  experience,
  contact,
  craft,
  expertise,
  protocol,
  hero,
  cases.hermizon,
  cases.shopcurator,
  cases.schedulepress,
  cases.wpdeveloper,
];
/* ============================================================================== */

/** The section neon per shot (matches the page's --neon), for placeholders. */
const SECTION_NEON: Record<ShotId, number> = {
  hero: 0xff3d9a,
  'case-hermizon': 0x19e3ff,
  'case-shopcurator': 0xb6ff2e,
  'case-schedulepress': 0xffad1f,
  'case-wpdeveloper': 0x9b6bff,
  craft: 0x19e3ff,
  expertise: 0xffad1f,
  lab: 0x9b6bff,
  experience: 0xff3d9a,
  process: 0x19e3ff,
  contact: 0xff3d9a,
};

const byId = new Map<ShotId, Sculpture>();
for (const s of SCULPTURES) {
  if (byId.has(s.info.id)) console.warn(`[studio] two sculptures for "${s.info.id}"; keeping the first`);
  else byId.set(s.info.id, s);
}

/** The sculpture for every shot, in SHOT_IDS order: registered, or the placeholder. */
export const LINEUP: readonly Sculpture[] = SHOT_IDS.map(
  (id) =>
    byId.get(id) ?? {
      info: { ...placeholder.info, id, neon: SECTION_NEON[id] },
      sdf: placeholder.sdf,
    },
);

/** True when the shot has a real sculpture (not the stand in). */
export const isRegistered = (id: ShotId) => byId.has(id);
