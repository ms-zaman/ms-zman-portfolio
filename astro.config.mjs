import { defineConfig, fontProviders } from 'astro/config';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://sharfuzzaman.com',
  // The dev toolbar ships its own dependencies, which Vite's optimizer treats as a
  // separate dependency graph from the site's. That graph is what kept returning
  // "504 (Outdated Optimize Dep)" for dev-toolbar/entrypoint.js on every reload —
  // noise that reads like a site error and drowned out real ones (it hid the WebGL
  // context loss behind it). Nothing here uses the toolbar, and it never ships to
  // production, so turning it off is free.
  devToolbar: { enabled: false },
  // Self-hosted, subset, preloaded fonts with metric-matched fallbacks. `display: 'swap'`: with
  // 'optional' a cold first visit on the Netlify preview rendered Arial, and first visits are the
  // ones that count here. The size-matched fallback keeps the swap cheap: CLS 0.026 desktop and
  // 0.001 mobile at 300ms latency and 200KB/s (an earlier, unmatched setup once cost 0.20).
  fonts: [
    {
      provider: fontProviders.google(),
      name: 'Hanken Grotesk',
      cssVariable: '--font-hanken',
      weights: [400, 500, 600, 700, 800],
      styles: ['normal'],
      subsets: ['latin'],
      display: 'swap',
    },
    {
      provider: fontProviders.google(),
      name: 'Geist Mono',
      cssVariable: '--font-geist-mono',
      weights: [400, 500],
      styles: ['normal'],
      subsets: ['latin'],
      display: 'swap',
    },
  ],
  integrations: [react(), sitemap()],
  markdown: {
    shikiConfig: {
      theme: 'github-light',
    },
  },
  build: {
    // Inline the stylesheets rather than linking them. The homepage sheet is ~60 kB
    // raw / 10 kB gz, and as an external <link> it was a render-blocking round-trip
    // in front of first paint (PSI: ~300 ms on mobile). Inlined it rides the HTML's
    // own brotli and costs no extra request.
    inlineStylesheets: 'always',
  },
  vite: {
    plugins: [tailwindcss()],
    build: {
      rollupOptions: {
        output: {
          // React only ships with the islands that need it (tabs, the form, blog search);
          // keep it in its own chunk so it is cached once across pages.
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'react';
            }
          },
        },
      },
    },
  },
});
