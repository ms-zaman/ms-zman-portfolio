/**
 * agent-docs: the plain text / markdown mirror of the site, for AI agents.
 *
 * The homepage is assembled from a dozen Astro components, so there is no markdown source to
 * serve back for `Accept: text/markdown`. This module builds that source from the same arrays the
 * components render (src/data/site.ts, the page's only fact source), so the
 * mirror cannot drift from the page: a change to content.ts changes both.
 *
 * Consumed by src/pages/index.md.ts and src/pages/llms.txt.ts.
 *
 * House rules apply here as on the page: no punctuation dashes and no compound word hyphens in
 * the prose (true ranges keep their en dash); the metrics are the four in content.ts and the
 * case readings, never inflated or merged (40+ packs developed and 500+ exported are different
 * facts); Hermizon is a client project only.
 */
import {
  cases,
  craft,
  cricket,
  expertise,
  issue,
  lab,
  library,
  next,
  now,
  numbers,
  person,
  releases,
  roles,
  steps,
  toolkit,
} from '../data/site';

export const SITE = 'https://sharfuzzaman.com';
export const EMAIL = person.email;

const current = roles[0];
const years = numbers[0];

/** One paragraph description reused by llms.txt and the OpenAPI summary. */
export const summary =
  `${person.name} is a ${person.role.toLowerCase()} in ${person.city}, Bangladesh (${person.tz}) with ` +
  `${years.n} ${years.l} who builds products for the web and ships them: WooCommerce stores, WordPress ` +
  `plugins, MCP integrations for AI assistants, and the deploys behind them. ${current.role} at ` +
  `${current.co}. ${person.status}.`;

/** An absolute URL for a site relative href; external links pass through. */
const abs = (href: string) => (href.startsWith('/') ? `${SITE}${href}` : href);
/** A markdown link, or plain bold text when there is nothing to link to. */
const named = (name: string, href?: string) => (href ? `[${name}](${abs(href)})` : `**${name}**`);

const glance = [
  ['Role', `${person.role} (${current.role} at ${current.co})`],
  ['Focus', expertise.map((e) => e.t).join(' · ')],
  ['Experience', `${years.n} ${years.l}`],
  ['Location', `${person.city}, Bangladesh (${person.tz})`],
  ['Availability', person.status],
  ['Email', EMAIL],
  ['Résumé', abs(person.resume)],
];

const work = cases
  .map(
    (c) =>
      `### ${c.name} (${c.tag}): <${c.href}>\n\n` +
      `*${c.sub}.* ${c.desc}\n\n` +
      `Readings: ${c.readings.map((r) => `${r.b} ${r.s}`).join(' · ')}.\n\n` +
      `Route: ${c.route.join(' · ')}.`,
  )
  .join('\n\n');

const shipped =
  releases.map((r) => `- ${r.date}: ${r.what} (${r.note}), ${r.where}: <${r.href}>`).join('\n') +
  `\n- Next: ${next.what}, ${next.note}.`;

const alsoBuilt = craft
  .map((c) => `- ${named(c.name, c.href)} (${c.badge}): ${c.desc}`)
  .join('\n');

const areas = expertise.map((e) => `- **${e.t}:** ${e.d} Seen in ${e.p}.`).join('\n');
const kit = toolkit.map(([group, items]) => `- **${group}:** ${items.join(', ')}`).join('\n');

const notebook = lab
  .map((e) => `- ${named(e.name, e.href)} *(${e.state.toLowerCase()})*: ${e.desc} Stack: ${e.stack}.`)
  .join('\n');

const protocol = steps.map((st, i) => `${i + 1}. **${st.t}:** ${st.d}`).join('\n');

const record = roles
  .map((r) => {
    const points = r.points ? '\n\n' + r.points.map((pt) => `- ${pt}`).join('\n') : '';
    return `### ${r.role}, ${r.co}, ${r.city} (${r.when})\n\n${r.desc}${points}`;
  })
  .join('\n\n');

/** The homepage, as markdown. Served at /index.md and via Accept negotiation on /. */
export const homeMarkdown = `# ${person.name}

> ${person.headline}
> ${person.city}, Bangladesh (${person.tz}) · **${person.status.toLowerCase()}**.

${person.intro}

${person.proof}

## At a glance

| | |
|---|---|
${glance.map(([k, v]) => `| ${k} | ${v} |`).join('\n')}

**Readings.** ${numbers.map((x) => `${x.n} ${x.l}`).join(' · ')}.

## Now (${issue.label})

${now.title}. ${now.desc} ${now.also}: ${abs(now.alsoHref)}

## Selected work

${work}

## Shipped

Releases and launches, newest first; the last line has not shipped.

${shipped}

## Also built

${alsoBuilt}

From the Templately library: ${library.map(([name]) => name).join(', ')}.

## Expertise

${areas}

## Toolkit

${kit}

## Notebook

Side projects and experiments, each labelled for what it is.

${notebook}

## How I ship

${protocol}

## Off the clock

${cricket.line} ${cricket.stats.map((x) => `${x.n} ${x.l.toLowerCase()}`).join(' · ')}. ${cricket.best} Full record: ${cricket.href}

## Experience

${record}

## Contact

${person.status}.

- Email: <${EMAIL}>
- GitHub: <${person.github}>
- LinkedIn: <${person.linkedin}>
- WhatsApp: <${person.whatsapp}>
- Résumé: <${abs(person.resume)}>
- Writing: <${SITE}/blog>
`;
