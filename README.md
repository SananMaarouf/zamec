# Astro × Sanity × i18n Starter

A template for multilingual static websites using **Astro 7**, **Sanity 6**, and
**TypeScript**.

This README is written to be useful both for:
1. **First-time users** setting up the template.
2. **Returning users** who need a quick re-onboarding months later.

## Returning in 6 months? Start here

Use this exact sequence:

```bash
git pull
npm install
cp .env.example .env   # only if .env is missing
npm run sanity:codegen
npm run sanity:dev   # terminal 1 — Studio at http://localhost:3333
npm run dev          # terminal 2 — Site at http://localhost:4321
```

Then confirm:
1. Site opens at <http://localhost:4321>
2. Content appears in both `en` and `nb` where translations exist

For content editing, run Studio in a separate terminal:
```bash
npm run sanity:dev
```
Studio opens at <http://localhost:3333> (or use the hosted Sanity Studio at manage.sanity.io).

## What this template includes

- Astro static site output (Studio runs separately, not embedded)
- Locale-aware routing (`en` default, `nb` secondary)
- Localized Sanity fields via `sanity-plugin-internationalized-array`
- Centralized, typed GROQ queries in `src/sanity/lib/queries.ts`
- Prebuilt schemas: `siteSettings`, `navigation`, `footer`, `page`,
  `post`, `category`, `theme`, and `blockContent`
- CMS-driven color palette: clients edit the light/dark theme tokens in the
  Studio instead of touching `src/styles/global.css` (see
  [Theme: colors and fonts from the CMS](#theme-colors-and-fonts-from-the-cms))
- CMS-driven typography: two Google Fonts (headings + body) picked from a
  previewed catalog in the same **Theme** document
- Tailwind CSS + shadcn UI setup
- Localized contact page (`/contact`, `/nb/contact`) with a TanStack Form + Zod
  form that POSTs to a Formspree endpoint (`FORMSPREE_URL`). The page copy and
  the form's wording come from the **Contact Page** singleton in the Studio,
  with localized fallbacks baked in. An
  optional column beside the form lists phone, email and social links; it only
  renders when the Studio has rows for it
- SEO defaults wired into the layout: per-page title/description, canonical,
  `hreflang` for both locales + `x-default`, Open Graph and Twitter cards with a
  1200×630 share image, generated `sitemap-index.xml` (`@astrojs/sitemap`) and
  a generated `robots.txt`, plus `WebSite`/`WebPage`/`BlogPosting` JSON-LD

## Prerequisites

Install before starting:

1. **Node.js 22.22+** (required by Astro 7 and Sanity 6; the image builds on `node:24-alpine`)
2. **npm 10+** (bundled with modern Node)
3. **Sanity account** (free tier is fine)
4. **Git**

## First-time setup (foolproof path)

### 1) Create your repository from this template

On GitHub:
1. Click **Use this template**
2. Create your new repository
3. Clone it locally

```bash
git clone <your-new-repo-url> my-site
cd my-site
```

### 2) Install project dependencies

```bash
npm install
```

### 3) Create or choose a Sanity project

If you need a new one:

```bash
npm run sanity:login
npm run sanity:create-project -- --display-name "My Site"
```

Save the **project ID** and **dataset name** (`production` is typical).

### 4) Create `.env`

```bash
cp .env.example .env
```

Set values:

```env
PUBLIC_SANITY_PROJECT_ID="your-project-id"
PUBLIC_SANITY_DATASET="production"
PUBLIC_SITE_URL="http://localhost:4321"
FORMSPREE_URL="https://formspree.io/f/your-form-id"
```

`FORMSPREE_URL` is the Formspree endpoint the contact page posts to. It is read
at build time and baked into the static HTML (a Formspree form id is public by
design), so it also has to be set as a Workers Builds build variable — see
[Deployment](#deployment-cloudflare-workers). Without it the form still renders,
but submitting shows the "not configured" message.

### 5) Keep Astro and Studio targeting the same Sanity project

This template has two config entry points:

1. `.env` (used by the Astro integration, and as a fallback by `sanity.cli.ts`)
2. `sanity.config.ts` (used by Studio config)

`sanity.cli.ts` prefers `SANITY_STUDIO_PROJECT_ID` / `SANITY_STUDIO_DATASET` when they are
set (as in CI) and otherwise falls back to `PUBLIC_SANITY_PROJECT_ID` /
`PUBLIC_SANITY_DATASET`, so the CLI and Studio target the same project.

Open `sanity.config.ts` and set:

```ts
projectId: "your-project-id",
dataset: "production",
```

If these values do not match `.env`, you may see content/schema mismatches.

### 6) Add local CORS origin

```bash
npm run sanity:cors-add -- http://localhost:4321 --credentials
```

This is required for the Astro dev server to query Sanity.

### 7) Generate schema/query types

```bash
npm run sanity:codegen
```

Run this any time you change:
- Sanity schemas
- Query selections in GROQ files

### 8) Start Studio and create required content

Start Studio in a second terminal:
```bash
npm run sanity:dev
```

Studio opens at <http://localhost:3333>. The layout expects singleton content — create these before running the Astro dev server:

| Document type | Why it matters | Minimum fields to fill |
|---|---|---|
| `Site Settings` | Global title + SEO defaults | `title` (`en`, `nb`) |
| `Navigation` | Main menu rendering | at least 1 `items[]` row with `label` + (`href` or `internalRef`) |
| `Footer` | Footer text/contact section | `address` (`en`, `nb`) and/or `copyright` |
| `Theme` | Site color palette (light + dark) and the two Google Fonts | nothing — every color and font starts at the template default |
| `Contact Page` | Copy, form wording and the "other ways to get in touch" column | nothing — every field falls back to the built-in copy |

Optional but recommended:
- `post` and `category` to validate list/detail routes
- `page` to validate CMS-driven `/{locale}/[page]` routes
- `Contact Page` (a singleton, opened from the sidebar). It is created on first open and cannot be duplicated; the route falls back to built-in copy while it is empty.

Publish all documents in Studio, then move on.

### 9) Run the Astro dev server

```bash
npm run dev
```

Open <http://localhost:4321> — content should appear in both `en` and `nb` where translations exist.

## Daily development workflow

When actively building:

1. Pull latest code and install deps after lockfile changes:
   ```bash
   git pull
   npm install
   ```
2. Start both servers (separate terminals):
   ```bash
   npm run sanity:dev   # terminal 1 — Studio at http://localhost:3333
   npm run dev          # terminal 2 — Astro at http://localhost:4321
   ```
3. If you changed schema/query types:
   ```bash
   npm run sanity:codegen
   ```
4. Before deploying:
   ```bash
   npm run build
   ```

## Locale behavior (important)

- Default locale is `en`
- Secondary locale is `nb`
- A localized page/post appears for a locale only when that locale has content
  for required localized fields

That means "missing page in one locale" is often data-related, not routing-related.

## Adding a new locale

For example, add `fr` in **all three places**:

1. `astro.config.mjs` → `i18n.locales`
2. `sanity.config.ts` → `internationalizedArray({ languages: [...] })`
3. `src/sanity/lib/locale.ts` → `LOCALES`

Then run:

```bash
npm run sanity:codegen
```

Restart `npm run dev` and add translations in Studio for existing documents.

## Theme: colors and fonts from the CMS

The palette and the fonts live in Sanity, not in a CSS file. Open **Theme** in
the Studio (<http://localhost:3333> → Theme), which has three tabs: **Colors**,
**Fonts** and **Layout**.

### Colors

- **Light mode / Dark mode** — 37 design tokens that every Tailwind/shadcn utility
  reads. Each one has a swatch picker plus a hex field and a starter value, so you
  only change what you want. The custom input shows a live preview of the palette
  plus a swatch grid.
- The 19 everyday tokens (`background`, `foreground`, `primary`, `border`, …) are
  always visible. The 18 rarely-touched ones (charts, sidebar, gradients,
  `muted-2`) live in a collapsed **Advanced** group.
- **Corner radius** — rounding for buttons, cards and inputs.
- Unset colors fall back to the starter palette, so a half-filled document still
  renders a complete, working site.

How it flows:

1. `src/sanity/schemaTypes/theme.ts` defines the `theme` document (a `themePalette`
   object used twice: light + dark).
2. `THEME_QUERY` in `src/sanity/lib/queries.ts` fetches it — **locale-free**.
3. `themeToCss()` in `src/lib/theme.ts` turns it into CSS custom properties.
4. `src/layouts/Layout.astro` inlines those properties into `<head>` of every page.

### Fonts (Google Fonts)

Two pickers choose the families the site loads from Google Fonts — one for
headings, one for everything else. Nothing is downloaded until you pick
something.

- **Heading font** — `H1`–`H6` in articles and pages, plus the site name.
- **Body font** — paragraphs, cards, buttons, navigation, captions. Buttons and
  form controls come along for free (Tailwind's preflight makes them inherit).
- **Site default** (the starting value for both) loads nothing and keeps the
  built-in stacks: body = the `--font-sans` stack, heading = the body font. A
  site that never opens this tab renders exactly as before.
- Choosing a body font on its own is fine: headings then follow it, because
  `global.css` defines `--font-heading: var(--font-body)`.
- The picker renders every family **in its own typeface** with a search box, and
  loads them lazily as rows scroll into view, so opening the tab costs one
  stylesheet and nothing else. The **Fonts** tab also shows a live headline +
  body-copy sample above the pickers.
- ~50 curated families across sans serif, serif, display, monospace and
  handwriting. A free-text field would be smaller, but a family Google does not
  have renders as a silent fallback with no error in either the Studio or the
  build.

How it flows:

1. `src/lib/google-fonts.ts` is the catalog: family name, category, the Google
   Fonts CSS2 axis parameter, and the fallback stack. It is imported by both the
   Studio and the site, so adding a font there makes it pickable in the Studio.
2. The two choices are stored on the same `theme` singleton as the colors
   (`fonts.heading` / `fonts.body`) — no separate document, no second fetch.
3. `themeToCss()` in `src/lib/theme.ts` emits `--font-body` / `--font-heading`
   into the same `html:root` block as the colors, and `themeFontsHref()` builds
   the stylesheet URL. `src/layouts/Layout.astro` renders that as a
   `<link rel="stylesheet">` plus two `preconnect`s. With **Site default** on
   both, no request to `fonts.googleapis.com` happens at all — the `<link>` is
   simply not emitted.
4. `src/styles/global.css` consumes the two variables: `body {
   font-family: var(--font-body) }`, `h1…h6 { font-family: var(--font-heading) }`,
   and `.font-heading` / `.font-body` utilities for anything else.

Adding a font to the catalog:

1. Find the family on [Google Fonts](https://fonts.google.com).
2. Read its exact axis spec from `https://fonts.google.com/metadata/fonts` (the
   `axes` field for variable families, the `fonts` keys for static ones) and add
   an entry to `GOOGLE_FONTS`.
3. Verify the URL the site will build actually loads:
   ```bash
   curl -sI "https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..900;1,400..900&display=swap"
   ```
   **Do not guess weights.** The CSS2 endpoint answers `400` for the *whole*
   request when a single requested value does not exist (`Bebas Neue:wght@400;700`
   — that family ships one weight), which silently drops the font from the page
   with no error in the Studio or the build. Everything already in the catalog
   was checked this way. Variable families are requested as a range, static ones
   only for the weights the design uses.
4. `npm run sanity:codegen`, so the Studio types include the new family.

i18n notes:

- **The palette and the fonts are language-neutral and are not localized.** There
  is no `language` field, no `internationalizedArray` wrapping, and a single
  lang-agnostic singleton id (`theme`). Colors do not translate and fonts do not
  either; a per-locale copy would silently split the theme and make the site
  depend on which doc the query picked up.
- `THEME_QUERY` takes **no `$locale` param** (`*[_type == "theme"][0]`), unlike the
  other queries. Every locale gets the same palette and the same two fonts, and
  each page links the identical Google Fonts stylesheet — so switching locale
  client-side needs nothing persisted.
- The palette is fetched once per build, not once per page: `src/sanity/lib/theme-query.ts`
  memoizes the promise, so with routes × locales pages the extra GROQ round-trip
  happens only once. The cache is **bypassed under `astro dev`** (`import.meta.env.DEV`):
  module state lives for the whole dev-server session, so a cached promise would pin
  the first palette and a color published in the Studio would only appear after
  restarting the server. In dev the query runs per request, so a browser refresh
  picks up the change.

Other notes:

- The generated CSS uses `html:root` / `html.dark` selectors on purpose: they beat
  the `:root` / `.dark` defaults in `global.css` on specificity, which is what makes
  the CMS values win both in `astro dev` (Vite injects the imported stylesheet at
  runtime) and in a production build (Astro hoists the stylesheet to the end of
  `<head>`). Do not replace them with plain `:root` / `.dark`.
- The starter palette in `src/lib/theme-tokens.ts` is the exact sRGB equivalent of
  the original `oklch(...)` values, which stay in `global.css` as the fallback used
  when no `Theme` document exists. Those `muted-2` / `gradient-*` fallbacks were
  rewritten because the original shadcnblocks values used the invalid
  `oklch(92.5%, 0%, 89.876%)` form (comma syntax + `%` hue), which browsers reject.
- Palettes are stored as plain hex strings, not `@sanity/color-input` objects. That
  plugin writes 18 attributes per color, which pushes a full light+dark palette past
  Sanity's 1000-attribute-per-document limit (the site only ever reads the hex
  anyway). Hex strings keep the whole document at ~80 attributes — which is also why
  the fonts fit comfortably: each one is a single string.
- Fonts are **not** per-mode and are not duplicated into the dark block: they are
  emitted once in `html:root`, and because `html.dark` does not redeclare them the
  same values keep applying in dark mode. Only the colors have a dark block.
- `global.css` no longer `@import`s a Google Font. The Inter import that used to sit
  at the top of the file was dead (nothing referenced the `Inter` family — every
  `font-sans` resolved to the OS stack) and a hardcoded import would re-introduce a
  font the client has not selected. Fonts now arrive only through the `<link>`.
- The two font variables are consumed with plain CSS (`body`, `h1..h6`) and a small
  `@layer utilities` block rather than an `@theme inline { --font-heading:
  var(--font-heading) }` alias: the alias form emits a self-referential
  `:root { --font-heading: var(--font-heading) }`, which only resolves by luck of
  declaration order.
- The site is static (`output: 'static'`) and colors **and fonts** are read at build
  time, so a published change appears after a rebuild/redeploy. In `astro dev` the
  next request picks it up — including fonts, which ride the same memoized fetch.
- To add a token: add it to `THEME_TOKENS` in `src/lib/theme-tokens.ts` (the Sanity
  field name is derived), add the matching `--token` to `global.css`, then run
  `npm run sanity:codegen`.

### Site preview (real pages, draft colors)

**Theme → Colors → Open site preview** opens the published Astro site in a large
Studio dialog. It is the actual site, not a mock: the header, gallery, article,
footer, 404 and contact form are the normal templates.

- **Browse** navigates the site normally (Home/Contact shortcuts are included).
  Internal links keep the preview marker; external links, `target="_blank"` and
  non-HTML assets are blocked so the iframe stays on this site.
- **Pick colors** overlays hover/selection outlines on annotated regions. Click
  a region (header, gallery tile, tile title, article, footer, contact form, …)
  to open its named, applicable tokens in the inspector with a native color
  control, current hex and reset. The list comes from explicit
  `data-theme-region` / `data-theme-tokens` annotations in the components — not
  from comparing computed colors.
- The dialog is fixed to the palette (light or dark) it was opened from. Draft
  palette values are applied as inline CSS custom properties inside the iframe
  only; all tokens, including fallbacks, are sent, while fonts/radius stay as
  published.
- The icon-only swatch grid remains keyboard accessible, so every token —
  including charts, sidebar and gradients — is still editable in the Studio.

Safety and scope:

- The site bridge only becomes active when the page is embedded in an iframe,
  the URL carries `?__themePreview=1`, and a `theme-preview:apply` message has
  arrived from the exact allowed Studio origin. Until that handshake it makes no
  page changes.
- postMessage uses strict `event.source`/`event.origin` checks on both sides and
  fixed `targetOrigin` values. No drafts API, credentials or CMS writes are
  involved; the iframe is sandboxed with `allow-scripts allow-same-origin`, and
  theme switching, form submission and popups are disabled while previewing.
- The site is still a static, published build. The dialog overlays unsaved draft
  palette values locally; the draft itself is autosaved by Sanity, and the
  published site changes only after **Publish** plus a rebuild/redeploy.

Configuration:

| Variable | Side | Purpose |
|---|---|---|
| `SANITY_STUDIO_THEME_PREVIEW_URL` | Studio env | Base URL of the Astro site to frame (e.g. `http://localhost:4321`, `https://www.example.com`). If unset, loopback Studio hosts default to `http://<host>:4321/`. |
| `PUBLIC_THEME_STUDIO_ORIGIN` | Site build env | Exact Studio origin allowed to frame the site (e.g. `https://your-project.sanity.studio`). If unset, local loopback builds accept the standard `http://localhost:3333`, `http://127.0.0.1:3333` and `http://[::1]:3333` origins; a deployed site stays preview-inactive. |
| `PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN` | Site build env | Optional exact origin of a page that embeds the Studio, when the Studio is not standalone (e.g. `https://www.sanity.io` for the Sanity Dashboard). Added to `frame-ancestors` only when `PUBLIC_THEME_STUDIO_ORIGIN` is valid; a full page URL or wildcard is ignored. |

Framing on a deployed site:

- The source `public/_headers` intentionally remains strict
  (`X-Frame-Options: SAMEORIGIN`). At build time, `astro.config.mjs` rewrites the
  generated `dist/_headers` **only** when `PUBLIC_THEME_STUDIO_ORIGIN` is one
  exact valid origin (HTTPS, or HTTP on loopback). It replaces that one line
  with `Content-Security-Policy: frame-ancestors 'self' <studio-origin>
  <ancestor-origin>` and leaves all other headers untouched. With it unset, the
  build output is unchanged.
- `PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN` is needed only when the Studio is
  embedded in another page: browsers require **every** ancestor in the frame
  chain, not just the immediate parent. For the Sanity Dashboard the direct
  parent is the Studio and the outer page is `https://www.sanity.io`, so set both.
  An identical or invalid extra value is ignored (the invalid case logs a
  non-value warning); the default stays the standalone Studio CSP.
- The extra ancestor only authorizes framing. The site bridge still accepts
  palette messages only from the exact immediate parent Studio origin; the
  Dashboard is never trusted to send or receive them.
- Headers added outside the static build — Cloudflare dashboard rules, a
  reverse proxy, or another middleware — are not touched by this hook. Remove or
  align their `X-Frame-Options` / CSP `frame-ancestors` for every ancestor, or
  the browser will refuse to render the iframe.
- `astro dev` does not serve `_headers`, so local development needs no framing
  setup.

Local smoke test:

1. Set `SANITY_STUDIO_THEME_PREVIEW_URL=http://localhost:4321` and (optionally)
   `PUBLIC_THEME_STUDIO_ORIGIN=http://localhost:3333` in `.env`; restart both
   servers.
2. Run `npm run dev` and `npm run sanity:dev`; open **Theme → Colors**.
3. Open the site preview, browse Home and Contact, then switch to **Pick
   colors** and click the header, a gallery tile/title, article text, footer and
   the contact form. Change a token, confirm the iframe updates, then Reset and
   confirm the starter hex returns.
4. Navigate to another internal page (handshake re-applies the latest palette)
   and reload the iframe. A site that never handshakes shows the timeout with a
   Retry button.

Tests: `node --test tests/theme-preview-protocol.test.ts` covers the shared
message allowlist/hex validation, spoofed-message rejection, URL marker
preservation and the region→token mapping.

## File map (where to edit what)

| Goal | File(s) |
|---|---|
| Change locales/default locale helpers | `src/sanity/lib/locale.ts` |
| Change Astro i18n routing | `astro.config.mjs` |
| Change Studio project/language plugin config | `sanity.config.ts` |
| Add/edit document schemas | `src/sanity/schemaTypes/*` |
| Change Studio sidebar organization | `src/sanity/structure.ts` |
| Color tokens + starter palette | `src/lib/theme-tokens.ts` |
| Google Fonts catalog (families, axis specs, fallback stacks) | `src/lib/google-fonts.ts` |
| CMS palette + fonts → CSS variables / stylesheet URL | `src/lib/theme.ts`, `src/layouts/Layout.astro` |
| Studio site preview (messages, bridge, dialog, regions) | `src/lib/theme-preview-protocol.ts`, `src/lib/theme-preview-regions.ts`, `src/lib/site-theme-preview.ts`, `src/sanity/components/site-theme-preview.tsx` |
| Built `_headers` framing rewrite | `astro.config.mjs` (`themePreviewHeaders`) |
| Memoized theme fetch | `src/sanity/lib/theme-query.ts` |
| Studio inputs for the palette | `src/sanity/components/palette-preview.tsx`, `src/sanity/components/color-swatch-input.tsx` |
| Studio inputs for the fonts | `src/sanity/components/fonts-preview.tsx`, `src/sanity/components/font-select-input.tsx`, `src/sanity/components/load-google-font.ts` |
| Fallback palette / font stacks / base typography | `src/styles/global.css` |
| Add or adjust data fetching | `src/sanity/lib/queries.ts` |
| Update layouts/components | `src/layouts/*`, `src/components/*` |
| SEO head (title, description, canonical, OG, JSON-LD) | `src/components/SEO.astro`, helpers in `src/lib/seo.ts` |
| Sitemap + robots | `astro.config.mjs` (`@astrojs/sitemap`), `src/pages/robots.txt.ts` |
| Update routes/pages | `src/pages/*` |
| 404 copy / markup | `src/components/NotFound.astro`; routes in `src/pages/404.astro` (→ `dist/404.html`) + `src/pages/nb/404.astro` (→ `dist/nb/404.html`); served by Cloudflare's `assets.not_found_handling: "404-page"`, which uses the nearest `404.html` |
| Contact page copy + form | Copy lives on the `contactPage` singleton (Studio: **Contact Page**); schema in `src/sanity/schemaTypes/contactPage.ts`; built-in fallbacks in `src/lib/ui-strings.ts` (`contact*`); form chrome/CMS overrides in `src/components/react/contact-form.tsx` + `src/lib/contact.ts`; routes in `src/pages/contact.astro` + `src/pages/[locale]/contact.astro` |
| Contact details column (phone, Instagram, …) | `contactDetails` on the same singleton; static markup in `src/components/react/contact-details.tsx`, brand marks in `brand-icons.tsx`; column layout in `ContactPage.astro` |
| Contact link in the menu | Navigation singleton: `showContact` + `contactLabel`, applied in `src/layouts/Layout.astro` |

## Command reference

| Command | Purpose |
|---|---|
| `npm run dev` | Run Astro dev server at http://localhost:4321 |
| `npm run build` | Build static production output to `dist/` |
| `npm run preview` | Preview production build locally |
| `npm run cf:preview` | Build, then serve `dist/` through the real Workers runtime (`wrangler dev`, :8787) |
| `npm run cf:dry-run` | `wrangler deploy --dry-run` — shows the asset count without deploying |
| `npm run cf:deploy` | Build and deploy to Cloudflare (run deliberately) |
| `npm run sanity:dev` | Run Sanity Studio directly |
| `npm run sanity:deploy` | Build and deploy the hosted Studio (first run also creates the app) |
| `npm run sanity:codegen` | Extract schema and generate `src/sanity/sanity.types.ts` |
| `npm run sanity:cors-add -- <origin> --credentials` | Allow frontend origin in Sanity CORS |
| `npm run sanity:dataset-list` | Show datasets in current Sanity project |

## Deployment (Cloudflare Workers)

Hosted as an **assets-only Worker**: `wrangler.jsonc` has no `main`, so `wrangler deploy`
uploads `dist/` and the edge serves it. No container, no nginx, no Node at request time —
and deliberately no `@astrojs/cloudflare` adapter, which exists for SSR.

```
push to main ──┐
Sanity webhook ─┴─▶ Cloudflare Workers Builds (git integration)
                     ├─ npm run build            (queries Sanity, prerenders every page)
                     └─ npx wrangler deploy      (uploads dist/ to the edge)
```

- `wrangler.jsonc` — assets from `./dist`, `not_found_handling: "404-page"` (serves the
  nearest `404.html`, so `/nb/*` keeps the Norwegian page), and the custom-domain `routes`
  entry left commented so the first deploy answers only on `*.workers.dev`.
- `public/_headers` — the caching and security headers that used to live in `nginx.conf`.
  Astro copies `public/` into `dist/`, and Workers parses the file at deploy time without
  ever serving it.
- **No site deploy workflow.** Workers Builds owns the site build + deploy; a GitHub Actions
  site deploy on the same branch would race it for the same Worker script. The separate
  [Studio deployment workflow](#deployment-sanity-studio-github-actions) only runs
  `sanity deploy` and never touches Cloudflare or `dist/`.

### One-time setup

1. **Worker** — Workers & Pages → Create → connect `SananMaarouf/zamec`; production branch
   `main`, root directory `/`, build command `npm run build`, deploy command
   `npx wrangler deploy`.
2. **Build variables** — Settings → Build. Every variable is build-time only:

| Variable | Purpose |
|---|---|
| `PUBLIC_SANITY_PROJECT_ID` | Baked into the build (public) |
| `PUBLIC_SANITY_DATASET` | Baked into the build (public) |
| `PUBLIC_SITE_URL` | Canonical origin, e.g. `https://www.sarazamecznik.com` — also drives the sitemap |
| `FORMSPREE_URL` | Contact form endpoint (public by design) |
| `PUBLIC_THEME_STUDIO_ORIGIN` | Exact Studio origin allowed to frame the site (see below); unset keeps `X-Frame-Options: SAMEORIGIN` |
| `PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN` | Optional outer page embedding the Studio, e.g. `https://www.sanity.io`; only used when the Studio origin is valid |

   These are **build** variables: the build fails fast with `Missing Sanity credentials`
   if the first two are absent. Setting them under Settings → Variables & Secrets
   (runtime), or as `vars` in `wrangler.jsonc`, does nothing — a prerendered site reads
   nothing at request time.

   **Theme preview framing (Sanity Dashboard).** To let the Dashboard embed the hosted
   Studio and the Studio embed the site, open **Worker → Settings → Build → Build
   variables**, environment **Production**, and add exactly:

   - `PUBLIC_THEME_STUDIO_ORIGIN=https://zamec.sanity.studio`
   - `PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN=https://www.sanity.io`

   Then redeploy/rebuild **only the site** (Deployments → retry, or the deploy hook) —
   no Studio deploy is needed. Verify the real response header:

   ```bash
   curl -sI https://www.sarazamecznik.com | grep -i '^content-security-policy:'
   # frame-ancestors 'self' https://zamec.sanity.studio https://www.sanity.io
   ```

   Both values must be **origins**, not page URLs: `https://www.sanity.io` is valid,
   `https://www.sanity.io/dashboard/...` is not and is ignored with a warning. A trailing
   slash is accepted and normalized (`https://zamec.sanity.studio/` is the same origin).
   For a standalone hosted Studio, omit the ancestor variable; for local loopback, no
   build variable is needed.
3. **Sanity webhook** (Manage → API → Webhooks) posting to the Worker's **deploy hook**
   (Settings → Build → Deploy hooks). A static build only picks up content through a
   rebuild, so the hook must re-run the build — the old `repository_dispatch` + GitHub PAT
   plumbing is gone with the workflow.
4. Add the production CORS origin, and deploy the Studio once:
   ```bash
   npm run sanity:cors-add -- https://your-site.example --credentials
   npm run sanity:deploy
   ```
   After this, edit content at the hosted Studio URL (`https://your-project.sanity.studio`).
5. **Cutover** — uncomment `routes` in `wrangler.jsonc` (or add a Custom Domain in the
   dashboard). That claims the DNS record and issues the certificate, which is the moment
   traffic leaves the container; keep the Dokploy app stopped-but-not-deleted until the
   new host has been verified for a while.

Note: Workers Builds runs `npm ci` **with** devDependencies — Astro, Tailwind and the
Sanity toolchain are build-time only for a static site, so never set `NODE_ENV=production`
in the build environment.

The retired container stack (`Dockerfile`, `nginx.conf`, `docker-compose.yml`, both
workflows) is preserved on the `self-host` branch as the rollback story.

## Deployment (Sanity Studio, GitHub Actions)

The **site** and the **Studio** deploy independently:

- Cloudflare Workers Builds still owns the static site — every push to `main` (and the
  Sanity webhook/rebuild) runs `npm run build` + `wrangler deploy` as described above.
- `.github/workflows/deploy-sanity-studio.yml` deploys the hosted Studio in Sanity after
  Studio-affecting changes on `main`: `sanity.config.ts`, `sanity.cli.ts`, `src/sanity/**`,
  the shared Studio modules `src/lib/theme-tokens.ts`, `src/lib/google-fonts.ts`,
  `src/lib/theme-preview-protocol.ts`, dependencies/`package-lock.json`, `tsconfig.json`,
  and the workflow itself. It can also be run from Actions → **Deploy Sanity Studio** →
  **Run workflow**, but a manual run is skipped unless it is on `main`.
- The workflow never builds or deploys the site. Its Studio build/deploy and Cloudflare
  Workers Builds' site build/deploy run in separate environments, so their use of the
  `dist/` path does not collide. Deployments are serialized to avoid concurrent
  `sanity deploy` runs; an in-progress run is not cancelled.

### One-time setup

1. `SANITY_STUDIO_APP_ID` must be the ID of an **existing** hosted Studio; the workflow
   will not create or guess one.
   - If the Studio is already hosted, copy the app ID from Sanity Manage (the project's
     **Studio** tab, or the ID printed by an earlier deploy).
   - Only for a first-time setup without a hosted Studio, create it locally once; this
     creates the Sanity app and prints its app ID:

     ```bash
     npm run sanity:deploy
     ```

2. In GitHub → Settings → Environments, create **`sanity-production`**. Add:

   | Kind | Name | Purpose |
   |---|---|---|
   | Variable | `SANITY_STUDIO_PROJECT_ID` | Same project as the site |
   | Variable | `SANITY_STUDIO_DATASET` | Same dataset as the site |
   | Variable | `SANITY_STUDIO_APP_ID` | Existing hosted Studio app ID from step 1 |
   | Variable | `SANITY_STUDIO_THEME_PREVIEW_URL` | Hosted site's HTTPS URL, e.g. `https://www.example.com` |
   | Secret | `SANITY_AUTH_TOKEN` | Sanity API token with deploy access (Manage → API → Tokens) |

   The token is exposed only to the deploy step. The workflow checks that every value is
   present and that the preview URL is HTTPS, without printing any values.
3. On the Cloudflare side, independently set the site's framing variables in **Worker →
   Settings → Build → Build variables**, environment **Production**:
   `PUBLIC_THEME_STUDIO_ORIGIN=https://zamec.sanity.studio` and, when the Studio is
   opened through the Sanity Dashboard, `PUBLIC_THEME_STUDIO_ANCESTOR_ORIGIN=https://www.sanity.io`.
   Rebuild/redeploy **only the site** afterwards; no Studio deploy is involved. Without
   the Studio origin the deployed site keeps `X-Frame-Options: SAMEORIGIN` and the
   Studio's Theme preview iframe is blocked. Verify with
   `curl -sI https://www.sarazamecznik.com | grep -i '^content-security-policy:'`.
   Both values are exact origins, not page URLs; a trailing slash is accepted, and the
   ancestor variable can be omitted for a standalone Studio. See
   [Site preview](#site-preview-real-pages-draft-colors) and
   [Deployment (Cloudflare Workers)](#deployment-cloudflare-workers).
4. Optionally set `PUBLIC_THEME_STUDIO_ORIGIN` locally too, to smoke-test framing against a
   locally running Studio.

`npm ci` installs devDependencies; the Sanity CLI and Studio toolchain are build-time only
for this static project.

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Studio at `:3333` fails to load content | Missing CORS origin | `npm run sanity:cors-add -- http://localhost:4321 --credentials` |
| Studio shows unexpected project content | `sanity.config.ts` projectId/dataset mismatch | Align `sanity.config.ts` with `.env` values |
| `sanity:codegen` fails or types are stale | Schema extraction/typegen not rerun | `npm run sanity:codegen` |
| Some content appears in `en` but not `nb` | Missing translation values in localized fields | Add missing locale values in Studio |
| Build succeeds but page content is empty | Required singleton docs not created | Create `Site Settings`, `Navigation`, `Footer` |
| A font picked in the Studio does not show up on the site | Static output — fonts are read at build time | Rebuild/redeploy (`npm run build`); in `astro dev` a refresh is enough |
| Site renders in a fallback typeface, no error anywhere | The Google Fonts URL 400s, e.g. a weight the family does not ship | Check the `<link>` href from the page source with `curl -sI`; fix `query` in `src/lib/google-fonts.ts` (see [Fonts](#fonts-google-fonts)) |
| Studio warns “is not in the font catalog” | The stored value is not in `GOOGLE_FONTS` (e.g. family removed) | Pick a font again, or re-add the family to `src/lib/google-fonts.ts` |
| Heading font unchanged although only the body font was set | Expected: “Site default” means *follow the body font* | Pick an explicit heading font |

## References

- [Astro i18n routing](https://docs.astro.build/en/guides/internationalization/)
- [Sanity localization patterns](https://www.sanity.io/docs/studio/localization)
- [Sanity + Astro integration](https://www.sanity.io/docs/astro)
