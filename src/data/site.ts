/**
 * Every fact the page prints. Components import from here and never invent
 * copy of their own: no new metric, date, client name or claim may appear
 * anywhere that is not in this file. Sources: redesign/case-studies-draft.md.
 *
 * House rules for visible copy: no dashes and no compound word hyphens
 * ("pixel perfect", "end to end"); true ranges like "Nov 2022 – present" keep
 * their en dash. Hermizon is a "Client project" only: never name its owner.
 */

export const person = {
  name: 'Sharfuzzaman',
  role: 'WordPress Developer',
  city: 'Dhaka',
  tz: 'GMT+6',
  coords: '23.81° N · 90.41° E',
  /** The header byline. `role` stays the plain job title for search and the markdown twins. */
  byline: 'Developer, builder, lifelong learner',
  status: 'Available for opportunities',
  headline: 'I build digital products and bring ideas to life.',
  intro: "I'm a developer with a builder's mindset, creating digital experiences for the web while exploring product thinking, design, and growth.",
  focus: ['Web', 'Product', 'Growth'],
  motto: 'Ideas are everywhere. I enjoy turning them into something real.',
  /** The facts behind the intro, kept under it so the claims stay sourced. */
  proof: '5+ years of production WordPress. Lately: a WooCommerce store I built and run, my own plugin on WordPress.org, and the releases of a plugin on 10,000+ sites that now has an MCP server for AI assistants.',
  resume: '/Sharfuzzaman-Resume.pdf',
  email: 'dev.mszaman@gmail.com',
  whatsapp: 'https://wa.me/8801764121252',
  github: 'https://github.com/ms-zaman',
  linkedin: 'https://www.linkedin.com/in/sharfuzzaman/',
};

/** The four fixed headline numbers (never inflate, never merge 40+ with 500+). */
export const numbers = [
  { n: '5+', l: 'years of production work' },
  { n: '10K+', l: 'installs of a plugin I release' },
  { n: '40+', l: 'template packs I developed' },
  { n: '700K+', l: 'users in the Templately ecosystem' },
];

/** Releases, newest first. `href` absent = not shipped yet. */
export const releases = [
  { date: '24 Nov 2026', iso: '2026-11-24', what: 'SchedulePress 5.4.0', note: 'MCP for Claude and ChatGPT', where: 'WordPress.org', href: 'https://wordpress.org/plugins/wp-scheduled-posts/' },
  { date: '10 Nov 2026', iso: '2026-11-10', what: 'ShopCurator 1.0', note: 'approved on WordPress.org', where: 'WordPress.org', href: 'https://wordpress.org/plugins/shopcurator/' },
  { date: '10 Nov 2026', iso: '2026-11-10', what: 'SchedulePress 5.3.8', note: 'Site Health warnings, UTM tags', where: 'WordPress.org', href: 'https://wordpress.org/plugins/wp-scheduled-posts/' },
  { date: '5 Nov 2026', iso: '2026-11-05', what: 'SchedulePress 5.3.7', note: 'security and sharing fixes', where: 'WordPress.org', href: 'https://wordpress.org/plugins/wp-scheduled-posts/' },
  { date: '29 Oct 2026', iso: '2026-10-29', what: 'Prostuti', note: 'Indian visa prep for Bangladesh', where: 'visaprep.sharfuzzaman.com', href: 'https://visaprep.sharfuzzaman.com/' },
  { date: '8 Oct 2026', iso: '2026-10-08', what: 'wpdeveloper.com homepage', note: 'built from Figma by pipeline', where: 'wpdeveloper.com', href: 'https://wpdeveloper.com/' },
  { date: '15 Sep 2026', iso: '2026-09-15', what: 'Hermizon', note: 'store live, first real order that night', where: 'hermizon.com', href: 'https://hermizon.com/' },
];
export const next = { what: 'SchedulePress dashboard', note: 'in design review, not shipped yet' };

export interface Shot { label: string; src: string; w: number; h: number }
export interface Case {
  slug: string; tag: string; name: string; sub: string; desc: string;
  readings: { b: string; s: string }[]; href: string; linkLabel: string;
  shots: Shot[]; route: string[];
}
const P = { w: 900, h: 1030 };
const L = { w: 1280, h: 900 };
export const cases: Case[] = [
  {
    slug: 'hermizon', tag: 'Client project · WooCommerce', name: 'Hermizon', sub: 'Women’s footwear store, Bangladesh',
    desc: 'I rebuilt the store on a custom block theme and six plugins of my own (phone sign in with SMS codes, courier booking, server side tracking), deployed it, and run it. The shop’s team manages it through an AI assistant that previews every change and waits for a confirm before it touches the live store.',
    readings: [{ b: '80%', s: 'lighter home page' }, { b: '1.36s', s: 'LCP, real users' }, { b: '34', s: 'MCP tools' }],
    href: 'https://hermizon.com/', linkLabel: 'Visit hermizon.com',
    shots: [
      { label: 'Home', src: '/work/hermizon/home.webp', ...P },
      { label: 'Shop', src: '/work/hermizon/shop.webp', ...P },
      { label: 'Product', src: '/work/hermizon/product.webp', ...P },
      { label: 'Bridal collection', src: '/work/hermizon/bridal.webp', ...P },
    ],
    route: ['Tampered plugin found', 'Block theme and six plugins', 'Staging, gate, deploy', 'Live 15 Sep 2026', '80% lighter, 1.36s LCP'],
  },
  {
    slug: 'shopcurator', tag: 'Own plugin · WordPress.org', name: 'ShopCurator', sub: 'Free WooCommerce plugin for block themes',
    desc: 'The fixes I wrote for one store solved problems every block theme shop has, so I rebuilt them as a plugin anyone can install: storefront blocks, a My Account area customers can actually use, size filters that only count what is in stock, and phone sign in with SMS codes.',
    readings: [{ b: '22', s: 'storefront blocks' }],
    href: 'https://wordpress.org/plugins/shopcurator/', linkLabel: 'View on WordPress.org',
    shots: [
      { label: 'WordPress.org', src: '/work/shopcurator/wporg.webp', ...P },
      { label: 'Quick view', src: '/work/shopcurator/quick-view.webp', ...L },
      { label: 'My Account', src: '/work/shopcurator/account.webp', w: 1280, h: 1465 },
    ],
    route: ['Fixes from one store', '22 blocks, rendered in PHP', 'WordPress.org review', 'Approved 10 Nov 2026'],
  },
  {
    slug: 'schedulepress', tag: 'WPDeveloper · MCP', name: 'SchedulePress', sub: 'Post scheduling and social sharing plugin',
    desc: 'I took the plugin’s MCP server from an internal branch to a public release, so Claude and ChatGPT can plan and share posts, with sharing off until an admin allows it and every share confirmed. I also run the Free and Pro releases: three in three weeks in November 2026.',
    readings: [{ b: '10K+', s: 'active installs' }, { b: '20', s: 'MCP tools' }],
    href: 'https://wordpress.org/plugins/wp-scheduled-posts/', linkLabel: 'View on WordPress.org',
    shots: [
      { label: 'Changelog, 5.4.0', src: '/work/schedulepress/changelog.webp', ...P },
      { label: 'WordPress.org', src: '/work/schedulepress/wporg.webp', ...P },
      { label: 'schedulepress.com', src: '/work/schedulepress/features.webp', ...P },
    ],
    route: ['MCP on a branch', 'Every blocking QA issue fixed', 'Sharing checked on the real path', '5.4.0 live 24 Nov 2026'],
  },
  {
    slug: 'wpdeveloper', tag: 'WPDeveloper · Elementor', name: 'WPDeveloper sites', sub: 'Company homepage and Black Friday 2026',
    desc: 'Instead of hand building every page, I generate the Elementor page data from Figma in Python, push it over the REST API and check it against the design in a headless browser. It built the wpdeveloper.com homepage and the Black Friday pages across five sites, with a backup before every live write.',
    readings: [{ b: '5', s: 'sites for Black Friday' }],
    href: 'https://wpdeveloper.com/', linkLabel: 'Visit wpdeveloper.com',
    shots: [
      { label: 'Homepage', src: '/work/wpdeveloper/home.webp', ...P },
      { label: 'Homepage, products', src: '/work/wpdeveloper/home-products.webp', ...P },
      { label: 'Black Friday', src: '/work/wpdeveloper/black-friday.webp', ...P },
    ],
    route: ['Figma file', 'Python to Elementor data', 'Headless check against the design', 'Live on five sites'],
  },
];

export const craft = [
  { name: 'Plugin Pilot', badge: '1st place · Startise AI Automation Competition', desc: 'Deploys WordPress plugins to many sites at once from a dashboard or from Slack, with site credentials encrypted at rest and Google Workspace sign in.' },
  { name: 'Saasar', badge: 'Official Astro themes directory', href: 'https://astro.build/themes/details/saasar-ai-saas-project-management-astro-theme/', linkLabel: 'View on astro.build', desc: 'A paid theme for AI SaaS and project management products, with 18 page templates. Built with Build2Next.' },
  { name: 'Prostuti', badge: 'Live', href: 'https://visaprep.sharfuzzaman.com/', linkLabel: 'Visit visaprep.sharfuzzaman.com', desc: 'A Bengali site that helps people in Bangladesh prepare Indian visa applications, with a photo checker that runs in the browser.' },
  { name: 'This site', badge: 'Astro · Netlify', desc: 'Built on Astro, static, deployed on Netlify. It also serves Markdown versions of its pages to AI agents.' },
];

export const library = [
  ['SaaStrive', 'https://templately.com/pack/saastrive-elementor-saas-template'],
  ['MindXtend', 'https://templately.com/pack/mindxtend-business-consultancy-template-gutenberg'],
  ['BookAnAir', 'https://templately.com/pack/bookanair-elementor-flight-booking-website'],
  ['NaturExplo', 'https://templately.com/pack/naturexplo-gutenberg-travel-eco-tourism-template'],
  ['FlexiDropper', 'https://templately.com/pack/flexidropper-elementor-dropshipping-agency-template'],
  ['SnapCatch', 'https://templately.com/pack/snapcatch-gutenberg-photography-template'],
  ['Multigency', 'https://templately.com/pack/multigency-elementor-multipurpose-template'],
  ['NooCodeHub', 'https://templately.com/pack/noocodehub-gutenberg-no-code-community'],
  ['HiringFinds', 'https://templately.com/pack/hiringfinds-elementor-job-board-template'],
  ['D-Care', 'https://templately.com/pack/d-care-gutenberg-dentist-clinic-template'],
] as const;

export const expertise = [
  { t: 'WooCommerce stores', d: 'Stores built for how people actually buy: phone first, cash on delivery, courier booking, SMS codes, server side tracking with Meta CAPI and GA4.', p: 'Hermizon' },
  { t: 'Plugin development', d: 'PHP plugins that pass WordPress.org review, with PHPStan, PHPCS and releases that can be rolled back.', p: 'ShopCurator · SchedulePress' },
  { t: 'MCP and AI integrations', d: 'Connecting AI assistants to real systems safely: a preview before every write, signed confirm tokens, admin switches, rate limits, OAuth.', p: 'Hermizon · SchedulePress' },
  { t: 'Elementor and Gutenberg', d: '40+ production template packs, pixel perfect at every breakpoint, built on Templately’s Global Style & Typography.', p: 'Templately' },
  { t: 'Deployment and operations', d: 'Hosting, staging and git based deploys: launch runbooks with a gate at the end, separate code and database rollbacks, email DNS.', p: 'Hermizon · this site' },
  { t: 'Performance', d: 'Measured first, then fixed: page weight, Critical CSS, Core Web Vitals from real users, not only lab scores.', p: 'Hermizon · this site' },
];
export const toolkit: [string, string[]][] = [
  ['WordPress', ['WordPress', 'WooCommerce', 'Elementor', 'Gutenberg', 'Block themes', 'Global Style & Typography']],
  ['Backend', ['PHP', 'MySQL', 'REST API', 'WP CLI', 'Composer', 'PHPStan', 'MCP', 'OAuth']],
  ['Frontend', ['HTML', 'CSS', 'JavaScript', 'React', 'Astro', 'WebGPU', 'Figma to code']],
  ['Ship', ['Git', 'GitHub Actions', 'Netlify', 'Cloudflare', 'xCloud', 'WordPress.org SVN']],
  ['Also', ['Python', 'Rust (learning)', 'SEO aware development']],
];

/** state: open source / in progress / prototype / learning. Private repos get no link. */
export const lab = [
  { state: 'Open source', name: 'DesignScan', href: 'https://github.com/ms-zaman/DesignScan', desc: 'Point it at a URL and get a DESIGN.md: design tokens extracted from any live site, ready for a coding agent.', stack: 'TypeScript · Playwright · CLI' },
  { state: 'Open source', name: 'Redline', href: 'https://github.com/ms-zaman/Redline', desc: 'Crawls news sources, classifies and geotags each incident with AI, stores it in Postgres and draws it on a live map.', stack: 'Next.js · Express · PostgreSQL · Leaflet' },
  { state: 'Open source', name: 'WordPress to Astro kit', href: 'https://github.com/ms-zaman/wordpress-to-astro-kit', desc: 'A starter app and a playbook for moving a WordPress site to Astro, taken from a real migration.', stack: 'Astro · WordPress' },
  { state: 'In progress', name: 'Onushondhan', desc: 'A verified hub for Bangla books and audiobooks, where every listing is checked before it goes up.', stack: 'Astro · Data · Bengali' },
  { state: 'Prototype', name: 'Afternote', desc: 'A Bengali first newsroom: a Rust API, an Astro site, and an MCP server that lets AI assistants read published news through audited tokens.', stack: 'Rust · Astro · MCP' },
  { state: 'Learning in public', name: 'Learning Rust', href: '/blog/learning-rust-variables-mutability-shadowing', desc: 'Lessons on what sits under the code I write every day: memory, ownership, concurrency. Written in Bengali.', stack: 'Rust · Blog' },
];

export const now = { title: 'Redesigning the SchedulePress dashboard', desc: 'In design review: upcoming and missed posts, cron health, and every failed share with a plain reason and a fix.', also: 'Also learning Rust', alsoHref: '/blog/learning-rust-variables-mutability-shadowing' };

/** Off the clock: ISCT20, Dhaka's inter software company T20 league. Player of the Match is 6 by
 * his own count; the ISCT20 profile shows 4 because two awards were never entered. */
export const cricket = {
  line: "Batting all rounder in ISCT20, Dhaka's inter software company T20 league. Six seasons, first for WPDeveloper and now for Startise.",
  best: 'Best: 131 off 47 balls against Primetech, November 2026.',
  stats: [
    { n: '806', l: 'Runs' },
    { n: '199', l: 'Strike rate' },
    { n: '21', l: 'Wickets' },
    { n: '6', l: 'Player of the Match' },
  ],
  href: 'https://www.isct20.com/#/playerprofile/3394',
};

export const roles = [
  {
    when: 'Nov 2022 – present', now: true, role: 'Frontend Developer', co: 'Startise', city: 'Dhaka',
    desc: 'Started on Templately template packs and now work across the company’s WordPress products: plugin releases, AI integrations, and the live marketing sites.',
    points: [
      'Release SchedulePress Free and Pro (10,000+ active installs); took its MCP server from an internal branch to public release in 5.4.0.',
      'Build WPDeveloper’s live sites from Figma with a Python to Elementor pipeline: the wpdeveloper.com homepage and Black Friday 2026 across five sites.',
      'Personally developed 40+ template packs and exported 500+, the majority of the team’s pack exports.',
      'Expert level Templately Global Style & Typography work; the internal reference point for it.',
      'Coordinate and review the work of a 4 member development team.',
    ],
  },
  { when: 'Jan – Oct 2022', role: 'Frontend Developer', co: 'American Best IT', city: 'Dhaka', desc: 'Built websites for marketing focused client projects, structured with SEO in mind. Clients included Alpha Omega Restoration Pros and Dera Resort.' },
  { when: 'Jan – Oct 2021', role: 'Jr. Web Developer', co: 'Technofelia', city: 'Dhaka', desc: 'Worked inside existing PHP codebases: customised CodeCanyon scripts, fixed bugs, and turned designs into pixel perfect frontends. Worked on YodaBD.' },
];

/** Four steps, in order; the order is the point. */
export const steps = [
  { t: 'Understand', d: 'Read the brief, the design and the data before writing code, and ask while it is still cheap to change.' },
  { t: 'Decide, in writing', d: 'Every real choice gets a short record: what, why, and what else was considered.' },
  { t: 'Check the real path', d: 'Tests are a start. I also check what a user actually touches, on a real install.' },
  { t: 'Release behind a gate', d: 'Staging first, a checklist, a rollback ready. If a check fails, it does not ship.' },
];

/** Netlify form: the form name and field names must not change. */
export const form = {
  name: 'contact',
  reasons: ['Full time remote role', 'Contract or part time role', 'A project (WordPress, WooCommerce, plugin)', 'Something else'],
};

export const issue = { label: 'November 2026', place: 'Dhaka' };
