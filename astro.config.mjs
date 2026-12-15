import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
// One strict origin validator shared with the browser bridge, so the CSP and
// the bridge can never disagree about which origins are acceptable.
import { resolveFrameAncestorOrigins } from './src/lib/theme-preview-protocol.ts';

// Vite loads PUBLIC_* into import.meta.env for src; loadEnv here is only used
// for `site`, which Astro reads at config time. The sitemap is built from the
// same value, so it must match the public origin exactly (no trailing slash) —
// keep PUBLIC_SITE_URL equal to the Site URL set in the Studio.
const {
  PUBLIC_SITE_URL,
  PUBLIC_THEME_STUDIO_ORIGIN,
  PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN,
} = loadEnv(process.env.NODE_ENV ?? '', process.cwd(), '');

/**
 * The Theme preview frames the site in the Studio, so the generated `_headers`
 * must allow that one Studio origin. When the Studio is itself embedded (e.g.
 * in the `sanity.io` Dashboard), CSP requires every ancestor in the chain, so
 * an optional extra ancestor origin is appended. The source `public/_headers`
 * stays strict (`X-Frame-Options: SAMEORIGIN`); this only rewrites the built
 * copy. The validator is shared with the bridge and accepts only a single
 * concrete HTTPS origin (or HTTP on loopback for local dev) — never a wildcard.
 */

/** Rewrite the built `_headers` root block to allow the configured Studio. */
function themePreviewHeaders() {
  return {
    name: 'theme-preview-headers',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const { origins, invalidAncestor } = resolveFrameAncestorOrigins(
          PUBLIC_THEME_STUDIO_ORIGIN,
          PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN,
        );
        if (!origins) {
          if (PUBLIC_THEME_STUDIO_ORIGIN) {
            logger.warn(
              'PUBLIC_THEME_STUDIO_ORIGIN is not a single exact HTTPS (or loopback HTTP) origin; _headers left strict.',
            );
          }
          return;
        }
        if (invalidAncestor) {
          logger.warn(
            'PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN is not a single exact HTTPS (or loopback HTTP) origin; ignoring it and keeping the standalone Studio CSP.',
          );
        }

        const file = fileURLToPath(new URL('_headers', dir));
        const source = await readFile(file, 'utf8');
        const line = 'X-Frame-Options: SAMEORIGIN';
        if (!source.includes(line)) {
          logger.warn(`No "${line}" in built _headers; framing rule unchanged.`);
          return;
        }
        const next = source.replace(
          line,
          `Content-Security-Policy: frame-ancestors 'self' ${origins.join(' ')}`,
        );
        await writeFile(file, next);
        logger.info(
          `Allowing the frame ancestor origin(s) ${origins.join(', ')} for the site.`,
        );
      },
    },
  };
}


export default defineConfig({
  site: PUBLIC_SITE_URL || 'http://localhost:4321',
  vite: {
    plugins: [tailwindcss()],
  },
  output: 'static',
  i18n: {
    defaultLocale: 'en',
    locales: ['en', 'nb'],
    routing: {
      prefixDefaultLocale: false,
      redirectToDefaultLocale: false,
    },
  },
  integrations: [
    themePreviewHeaders(),
    react(),
    sitemap({
      // Error pages must never be listed.
      filter: (page) => !new URL(page).pathname.match(/\/404\/?$/),
      // Emit trailing-slash URLs, the form static output is served at and the
      // form SEO.astro uses for the canonical.
      serialize: (item) => {
        const url = new URL(item.url);
        if (!url.pathname.endsWith('/')) url.pathname = `${url.pathname}/`;
        item.url = url.toString();
        return item;
      },
    }),
  ],
});
