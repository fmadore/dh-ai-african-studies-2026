# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Static conference website for "Charting New Territory: Digital Humanities and AI in African Studies" (18-20 February 2026, Hanover, Germany). Funded by Volkswagen Foundation.

The workshop has taken place: the site is now a post-event archive (photos, interviews, concept map, position paper). Write copy in past tense; treat outcome pages as the primary content.

**Live Site:** https://fmadore.github.io/dh-ai-african-studies-2026/

## Commands

```bash
npm run dev          # Start dev server at localhost:5173
npm run build        # Production build to /build
npm run preview      # Preview production build
npm run check        # TypeScript type checking
npm run lint         # ESLint, --max-warnings 0 (a warning fails it)
npm run format       # Format all files with Prettier
npm run format:check # Verify formatting (used in CI)
```

**Update references from Zotero:**

```bash
npm run fetch:references
```

Requires `ZOTERO_API_KEY` in `.env` (see `.env.example`) or the environment. Runs
`python3` (`python` on Windows); set `PYTHON` to use another interpreter. It lists
keywords that differ only in case or hyphenation: the site merges them at build time
(`unifyTagVariants`, with old `?tag=` links redirected), but they stay separate in Zotero.

**Discover new references (ACL Anthology + arXiv + OpenAlex):** run the `discover-references`
skill (`.claude/skills/`). `npm run discover:references -- harvest` collects papers
about Africa not yet in the bibliography or in `scripts/reference-discovery-ledger.json`;
`reference-triage` Haiku agents (`.claude/agents/`) decide in parallel, then one
`reference-zotero-writer` agent adds the inclusions to the Zotero subcollection
"À valider" through the Zotero MCP, sequentially; `-- record` updates the ledger. Papers
go to Zotero as generated CSL-JSON, never BibTeX (Zotero's BibTeX import cuts abstracts
at `{\%}`) or arXiv URLs (arXiv throttles Zotero's fetch). ACL versions win over arXiv
preprints and OpenAlex copies. OpenAlex (keyless, generic User-Agent: never add a key or
contact address) brings DH journals, Africanist journals, books and chapters. The
site reads only the parent collection, so nothing is published until the user moves an
item there and refreshes. Commit the ledger after every run; never ledger a paper whose
Zotero write failed.

**Optimize images after adding any to `static/images/`:**

```bash
npm run optimize:images
```

Portraits also get a 192px avatar in `participants/thumbs/`, which is what pages show
(`portraitThumbnail()`). Every gallery photo needs an entry in
`src/lib/data/photo-descriptions.ts` saying what the frame shows; name nobody in it.

It also downloads the poster of any interview in `interviews.ts` that has none in
`static/images/interviews/`; pages use YouTube's thumbnail until it exists.

## Published Position Paper

The paper was published on 9 September 2026 in ZMO Programmatic Texts, no. 16,
pages 1–24 (DOI: 10.58144/20260827-000).

- `/position-paper` is its public bibliographic landing page; `/position-paper/read`
  is the permanent, indexed full-text reader.
- The final Markdown, reader routes and EPUB belong in the repository and normal
  production builds. There is no longer a reader on/off toggle.
- Use `npm run dev` for development. Use `npm run export:epub` after changing the
  text or metadata, and include the regenerated EPUB. `npm run build:paper` exports
  and builds together (Python 3 required; `EPUB_PYTHON` may specify the executable).
- Keep reader CSS imported only by `PositionPaperReader.svelte` so other routes
  do not load its styles or Atkinson Hyperlegible font.
- The corrected publisher PDF has not yet been supplied. Keep `pdfAvailable`
  false and use the DOI's publisher-edition link until that PDF is available.
- The publication date is `paperPublicationDate` in `position-paper-meta.ts`.
  Print it with `formatLongDate()` (UTC-pinned); never type the date into copy.

## Technology Stack

- **Framework:** SvelteKit with Svelte 5 (runes syntax mandatory)
- **UI:** Flowbite Svelte — `vite.config.ts` marks its `dist/**/*.js` modules
  side-effect-free so unused component themes are tree-shaken; keep that rule.
  `src/app.css` scans only the Flowbite folders in use; importing a new Flowbite
  component fails `tests/unit/flowbite-source.test.ts` until its folder is added,
  and so does a listed folder nothing reaches any more: remove it.
- **Styling:** Tailwind CSS v4
- **Maps:** Leaflet + MapLibre GL basemap (both dynamically imported) —
  OpenFreeMap vector styles, keyless; never reintroduce a keyed raster provider.
  `maplibre-gl` uses the 6.16 patch line with `@maplibre/maplibre-gl-leaflet` 0.1.4.
  v6 requires `setWorkerUrl()` with Vite's `?worker&url` import before map creation.
  Plain `?url` omits the worker's shared module in production and can leave a blank
  basemap. WebGL2 is required; unsupported browsers show the directory fallback.
  Run the map browser regressions and inspect real rendered tiles on dependency bumps.
  The libraries load only when the map nears the viewport and the page is idle
  (`whenVisibleAndIdle`), and on phones only on the "Show map" button;
  `tests/bundle-budget.mjs` budgets them separately.
- **Graph:** D3 force layout (dynamically imported)
- **Fonts:** Self-hosted via @fontsource-variable (no Google Fonts requests) —
  Outfit (display), Plus Jakarta Sans (UI), Source Serif 4 (reading voice)
- **Deployment:** GitHub Pages (static adapter)

## Svelte 5 Runes (Required)

Always use runes syntax:

```svelte
<script lang="ts">
  let count = $state(0); // reactive state
  let doubled = $derived(count * 2); // computed values
  let { title } = $props(); // component props
  $effect(() => {
    /* side effects */
  });
</script>
```

Do NOT use legacy syntax (`export let`, `$:` reactive statements).

## Path Helpers (Critical for GitHub Pages)

All internal links and assets must use path helpers from `#lib/utils/paths`:

```typescript
import { resolveAppPath, resolveAssetPath } from '#lib/utils/paths';

const href = resolveAppPath('/schedule'); // For routes

const src = resolveAssetPath('/images/logo.png'); // For static assets
```

This handles the `/dh-ai-african-studies-2026` base path in production.

## Architecture

### Data Layer (`src/lib/data/`)

- `workshop-info.ts` - Dates, venue, organizers, funder (single source of truth)
- `schedule.ts` - Three-day workshop schedule + session-type styling metadata
- `participants/` - Individual `.ts` files auto-imported via `import.meta.glob`
- `references.json` - Fetched from Zotero API. Pages read it through
  `src/lib/server/references.ts`, never directly. `/references` prerenders the first 20
  works and fetches `references/index.json`; `references/bibliography.bib` serves readers
  without JavaScript. Do not inline the whole index in the page again.
- `publications.ts` - Reports, citing works and talks listed on `/publications`
- `thematic-groups.ts` (canonical group-name union), `work-streams.ts` - Conference structure
- `interviews.ts` - Participant video interviews
- `photos.ts`, `photo-descriptions.ts` - Photo categories + media credit; alt text per photo

Home and about reduce participant data in their `+page.server.ts` (counts,
names, person cards) so other participants' records and bios stay out of their
client bundles. Do the same rather than importing `#lib/data/participants` there.

### Adding Participants

Create `src/lib/data/participants/firstname-lastname.ts`:

```typescript
import type { Participant } from '#lib/types/participant';

export const firstnameLastname: Participant = {
  name: 'Firstname Lastname',
  affiliation: 'University Name',
  affiliationCoordinates: { latitude: 0.0, longitude: 0.0 },
  country: 'Country',
  role: 'Participant', // | 'Co-organizer' | 'Student assistant'
  bio: 'Biography...',
  researchRegions: ['West Africa']
};
```

No manual registration needed - files are auto-imported.

### SEO Pattern

Every page uses the shared `SeoHead` component:

```svelte
<script lang="ts">
  import SeoHead from '#lib/components/SeoHead.svelte';
  import { createSeoMeta, createWebPageJsonLd } from '#lib/utils/seo';

  const seo = createSeoMeta({ title: 'Page', description: '...', path: '/route' });

  const webPageJsonLd = createWebPageJsonLd({
    name: seo.title,
    description: seo.description,
    url: seo.canonical
  });
</script>

<SeoHead {seo} jsonLd={webPageJsonLd} />
```

Only home, about, and schedule additionally pass `createWorkshopEventJsonLd({ description, url })` — Event structured data on ancillary pages reads as spam to search engines. The sitemap is generated at build time by `src/routes/sitemap.xml/+server.ts`; add new routes there.

- Descriptions stay ≤160 characters; `tests/unit/seo.test.ts` enforces it for
  `SITE_DESCRIPTION` and `paperSummary`. The paper pages' description is
  `paperSummary` (`position-paper-meta.ts`), condensed from the abstract; scholarly
  meta tags and JSON-LD carry the verbatim abstract. Keep `paperSummary` off
  `positionPaperMeta`, which the EPUB exporter serialises whole.
- The sitemap emits `lastmod` only where a real content date exists (the paper
  routes, from `paperPublicationDate`). Never stamp the build date.
- `static/robots.txt` is inert on a project Pages site (crawlers read only the
  host root's); it is kept for a future custom domain. Never `Disallow`
  `/concepts/embed`: a crawler must fetch it to see its `noindex`.
- `src/routes/+error.svelte` is the 404 page. The adapter's `fallback: '404.html'`
  renders it as a client-only shell that GitHub Pages serves for unknown paths.

### Key Components (`src/lib/components/`)

- `Header.svelte`, `Footer.svelte` - Global layout
- `SeoHead.svelte`, `PageHero.svelte` - Shared page head + hero (use on every page)
- `AppButton.svelte` - Primary/secondary CTA button (`variant` prop)
- `UrlTabs.svelte` - SSR-complete, progressively enhanced URL-synced tabs
- `ParticipantsMap.svelte` - Leaflet interactive map on an OpenFreeMap basemap
- `ConceptGraph.svelte` - D3 force-directed concept map; it keeps UI state and
  accessibility, and `concept-graph/` holds the rest: `graph-simulation.ts` (D3
  force, zoom, drag; loaded on demand), `graph-renderer.ts` (painting),
  `graph-selection.ts` (undirected neighbour sets), `graph-navigation.ts`
  (arrow-key roving focus), `graph-viewport.ts` (fit to viewport),
  `graph-fullscreen.svelte.ts` (Fullscreen API, fixed-overlay fallback on iOS),
  `graph-labels.ts` (which labels fit, at a readable size), `graph-stage.css` (ink tokens
  and fullscreen states), `graph-tooltip.svelte.ts`, `graph-config.ts` (stage palette), and the `Graph*.svelte` controls, search,
  filters, detail panel, tooltip, selection pill and text view
- `PhotoViewer.svelte` - Justified, uncropped photo rows + lightbox
- `LiteYouTube.svelte` - Click-to-load YouTube facade (never embed iframes eagerly)
- `ReferenceFacets.svelte`, `ReferenceCard.svelte`, `Pagination.svelte`, `SearchFilter.svelte`, `ExportReferences.svelte` - Bibliography UI

## Design Philosophy: Future Forward

The site uses a **"Future Forward"** aesthetic - sophisticated and tech-forward without cultural clichés. This emphasizes the digital/AI focus of the conference while maintaining academic professionalism.

### Core Principles

1. **Teal (secondary) as dominant accent** over terra cotta (primary)
   - Teal represents digital/future themes
   - Terra cotta reserved for CTAs and warmth accents
   - `.text-gradient-teal` is reserved for the **homepage h1 only** — nine
     gradient page titles turn a signature into wallpaper. `.link-secondary`
     for links.
2. **One ambient field, page-level** — not one per section
   - The dot mesh is a single fixed pseudo-element on `.app-shell` in
     `+layout.svelte`, masked to fade out by 65% of the viewport.
     `.app-shell--no-mesh` turns it off (used on `/concepts`).
   - `.bg-radial-glow` is for the homepage hero only.
3. **Rhythm comes from bands, not from floating slabs**
   - `.band` / `.band-tight` for vertical rhythm, `.band-sunken` for a
     recessed band, `.band-ink` for a dark band, `.band-bleed` for full width.
   - One sunken band and one ink band per long page — no more. The footer's
     `.band-sunken` is global chrome and is exempt.
   - `.surface-panel` is solid (no `backdrop-filter`). Glass survives only in
     `.surface-glass`: the sticky header and the lightbox chrome.
4. **Orchestrated entrance animations** with staggered timing
   - Hero delays: title 60ms → subtitle 180ms → eyebrow 240ms → lede 300ms →
     CTAs 360/440/520ms (`.animate-hero-*` in `utilities.css`)
   - Sections: Use `use:reveal` action with `.animate-section-reveal`
   - Children: `.stagger-children` staggers the first six only; anything past
     that joins the tail, so large grids don't all land at once.
5. **Section headers: eyebrow + heading + left rule**
   - Use the `.section-head` pattern (`.section-head__eyebrow` + a heading);
     the rule is drawn by a pseudo-element. There is no centred variant.
6. **Cap the measure on running text**
   - `--measure-prose` (68ch) via `.prose-serif` / `.prose-measure`, and
     `--measure-lede` (46ch) via `.text-lead`. Wide containers are for grids;
     text inside them still needs a column.
7. **Static cards by default**
   - `.card-surface` does not lift. Use `.card-surface--link` only when the
     card really is a link or a button — hover feedback on a non-target is a
     false affordance.

### Page Structure Pattern

```svelte
<script lang="ts">
  import { reveal } from '#lib/utils/reveal';

  // ... other imports
</script>

<!-- Hero/Header Section — every page uses the shared PageHero component -->

<PageHero eyebrow="Section" title="Page Title" lede="One-sentence description." />

<!-- Content Sections: a band, not a floating panel -->

<section class="band padding-inline-section">
  <div class="content-width-wide animate-section-reveal" use:reveal>
    <div class="section-head">
      <p class="section-head__eyebrow">01 — Context</p>

      <h2 class="heading-section">Title</h2>
    </div>

    <p class="prose-serif">Running text, capped at 68ch.</p>
  </div>
</section>
```

### Animation Guidelines

- **Subtle & Professional**: `--transition-micro` (150ms), `--transition-base` (220ms), `--transition-slow` (360ms) from `tokens.css`; hero entrances run 360–520ms
- **Scroll reveals**: Trigger once the element enters the bottom ~88% of the viewport (rootMargin-based — never use a fixed intersection ratio: it is unreachable for elements taller than the viewport and leaves them invisible)
- **Respect `prefers-reduced-motion`**: The `reveal` action handles this automatically
- **Stagger delays**: 60ms between the first six children; the rest join at 300ms
- **Don't wrap very tall grids in a single `use:reveal`** — apply it per card instead

## Custom CSS Classes

Use these defined in `src/app.css` instead of arbitrary Tailwind:

### Surfaces

- `.surface-panel` (solid), `.card-surface` / `.card-surface--link`,
  `.surface-glass` (sticky header + lightbox only)
- `--surface-1` / `--surface-2` / `--surface-3` / `--surface-ink`

### Bands (vertical rhythm)

- `.band`, `.band-tight` — section padding from `--section-gap*`
- `.band-sunken`, `.band-ink`, `.band-bleed`

### Typography

- `.heading-display`, `.heading-section`, `.heading-sub`
- `.section-head` + `.section-head__eyebrow` — the standard section header
- `.prose-serif`, `.prose-serif-sm`, `.text-lead` — the Source Serif 4 voice
- `.prose-measure` (68ch); `.text-lead` carries the 46ch lede measure
- `.text-gradient-teal` — homepage h1 only

### Backgrounds

- `.app-shell::before` — the single page-level dot mesh
- `.bg-radial-glow` — homepage hero only
- `.gradient-hero-future` — teal-dominant hero gradient

### Accessibility

- `.tap-target` — 44px minimum hit area for text-only controls
- Focus is a real `outline` in teal (`--focus-ring`), never a `box-shadow`

### Animations

- `.animate-section-reveal` + `use:reveal` - Scroll-triggered fade-up
- `.stagger-children` - Auto-stagger (first six children only)
- `.animate-hero-title`, `-subtitle`, `-eyebrow`, `-lede`, `-cta`/`-cta-2`/`-cta-3` - Hero entrance

**Theme colors:** primary (Deep Terra Cotta #e05d44), secondary (African Teal #0d9488)

## Static Site Constraints

- All routes must be prerenderable: `src/routes/+layout.ts` sets
  `export const prerender = true`. The `404.html` fallback switches off
  adapter-static's `strict` check, so `tests/unit/site-data.test.ts` fails
  instead on any `prerender = false`/`'auto'` or `ssr = false`.
- No server-side code (API routes, form actions with POST)
- External links to full URLs work normally

## Validation and generated artifacts

Use Node 26. `npm run test:python` and `npm run test:scripts` exercise offline data
transformations. Test the build with `BASE_PATH=/dh-ai-african-studies-2026` (in Git Bash
`BASE_PATH=//dh-ai-african-studies-2026`, or MSYS turns it into a Windows path);
all browser navigation must use `sitePath` from `tests/e2e/helpers.ts`.
`npm run test:static` checks that programme, directory and reader content survive
without hydration. Production deploy depends on the full validation job.

After changing paper content, parser or metadata, run `npm run export:epub` and
`npm run check:epub`. Image optimization must preserve unchanged derivative bytes:
keep `scripts/image-optimization-manifest.json` and future archived originals.
Graph selection counts distinct seed neighbours, never both directions twice.
The concept map is a snapshot: when the graph is rebuilt from the notes, update
`conceptGraphBuiltOn` in `concept-graph-data.ts`, which `/concepts` prints.
Do not claim private source notes were rerun when repairing only a published snapshot.
