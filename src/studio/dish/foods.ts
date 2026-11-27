/**
 * The food sources in the Notebook's petri dish, shared by the GPU scene (where the mould is
 * drawn to them) and the Notebook's DOM labels (which name and link them). One list, so a label
 * can never drift from its food. The names are the six notebook entries from
 * src/components/studio/content.ts; nothing here invents a fact.
 *
 * `at` is in dish coordinates: (0, 0) is the dish centre, y points down, and the dish rim is the
 * unit circle (keep every point inside radius 0.8). The canvas is square, so a DOM label sits at
 * left = (x * DISH_RADIUS * 0.5 + 0.5) * 100% and top likewise.
 *
 * `size` is the food's weight: open source entries are full flakes, the rest are crumbs (the
 * same honest scale as the state tags). The mould starts at the centre.
 */
import { lab } from '../../components/studio/content.ts';

/** Rim radius as a fraction of half the canvas. */
export const DISH_RADIUS = 0.94;

export interface Food {
  id: string;
  name: string;
  size: 'case' | 'crumb';
  at: [number, number];
  /** The Notebook entry's anchor. */
  href: string;
  /** Which way the label hangs from its flake. */
  dir: 'up' | 'down' | 'left' | 'right';
  /** The entry's state, as content.ts prints it (the label shows the same state mark as the entry). */
  state: string;
}

/** An entry's id in the Notebook list: `#lab-<slug>`. */
export const entryId = (name: string) => `lab-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')}`;

/** Where each entry lies on the agar, by name. Every notebook entry must have a place. */
const PLACES: Record<string, { at: [number, number]; dir: Food['dir'] }> = {
  DesignScan: { at: [-0.5, -0.4], dir: 'up' },
  Redline: { at: [0.5, -0.42], dir: 'up' },
  'WordPress to Astro kit': { at: [0.08, 0.62], dir: 'down' },
  Onushondhan: { at: [-0.64, 0.42], dir: 'right' },
  Afternote: { at: [0.64, 0.18], dir: 'left' },
  'Learning Rust': { at: [0, -0.62], dir: 'up' },
};

export const foods: Food[] = lab.map((entry) => {
  const place = PLACES[entry.name] ?? { at: [0, 0.4] as [number, number], dir: 'down' as const };
  return {
    id: entryId(entry.name),
    name: entry.name,
    size: entry.state === 'Open source' ? 'case' : 'crumb',
    at: place.at,
    href: `#${entryId(entry.name)}`,
    dir: place.dir,
    state: entry.state,
  };
});
