# Sharfuzzaman — WordPress Developer Portfolio

A single page portfolio staged as a photographer's studio ("Atelier", branch
`exp/atelier`), plus a blog. Built with Astro; the sculptures are raymarched
live with typegpu on capable devices and shown as rendered posters everywhere
else.

**Live:** [sharfuzzaman.com](https://sharfuzzaman.com)

See [ATELIER.md](./ATELIER.md) for the concept, the content rules and the
design system.

---

## Tech stack

- **Astro 6** — static output, islands only where needed
- **typegpu / @typegpu/sdf / @typegpu/kit** — the studio scene and the Notebook
  dish, loaded by dynamic import behind a capability gate (`src/scripts/studio.ts`)
- **React 18** — one island only: the blog search (`BlogSearch.jsx`, Fuse.js)
- **Vanilla CSS** — tokens in `src/styles/studio.css`, component styles scoped
  in each `.astro` file, the blog in `src/styles/studio-reading.css`
- **Instrument Serif / Instrument Sans / Geist Mono** — self hosted in
  `public/studio/fonts`, preloaded, `font-display: optional`
- **Netlify Forms** — contact form (honeypot, AJAX with a no JS fallback)

## Project structure

```
src/
├── pages/
│   ├── index.astro              # Home: the Atelier, nine sections
│   ├── 404.astro                # Not found, in the studio
│   ├── blog/index.astro         # Blog index + search
│   ├── blog/[slug].astro        # Blog post
│   └── *.md.ts, llms.txt.ts     # Markdown twins and llms.txt for agents
├── layouts/
│   ├── StudioLayout.astro       # Home shell: the GPU stage, JSON-LD
│   └── BlogLayout.astro         # Reading room shell: blog, posts, 404
├── components/studio/           # Nav, Footer, the sections, Stamp, Mark
│   └── content.ts               # The only source of facts printed on the page
├── studio/                      # The renderer: gpu/, sculptures/, dish/, clouds/
├── scripts/                     # studio.ts (stage loader), flaps.ts, settle.ts, analytics
├── styles/studio.css            # Design tokens and shared classes
├── styles/studio-reading.css    # Blog, post and 404 styles
└── blog/                        # Posts (Markdown)
public/studio/                   # Fonts, posters (rendered from the same scene), portrait
public/work/                     # Case study screenshots and their thumbnails
```

`src/components/harbour`, `src/layouts/HarbourLayout.astro`, `src/styles/sky-*.css`,
`src/scripts/sea.ts` and `public/harbour` belong to the Night Harbour concept on
`main`. No page on this branch imports them; they can be removed when the
Atelier is promoted (the `fonts` block in `astro.config.mjs` goes with them).

## Getting started

Node 24 (`.nvmrc`).

```bash
npm install
npm run dev       # dev server
npm run check     # astro check (types)
npm run build     # production build to dist/
npm run preview   # serve dist/
```

Posters: `?studio-capture=<shot>` renders one sculpture for capture (see the
engine notes in `src/studio/contract.ts`).

## Deployment

Netlify, automatic builds. See `netlify.toml` for build config, redirects and
headers.

## License

MIT
