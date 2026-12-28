# DCLASSIFIED

A full-screen 3D map of the world's data centers, built only on public data. SvelteKit static site plus a build-time data pipeline.

Read `PRODUCT.md` for what it is, `DESIGN.md` before any UI or map change, `docs/decisions.md` for why things are as they are, `docs/data.md` for data rules and `docs/deploy.md` for hosting.

Current milestone: 0.4.0. Do not build or link to features that `PRODUCT.md` lists as planned.

## Commands

Node 22.17 or newer, pnpm 12.

| Command | Does |
|---|---|
| `pnpm install` | Dependencies and Git hooks |
| `pnpm dev` | Development server |
| `pnpm check` | Svelte and TypeScript type check |
| `pnpm lint` / `pnpm format` | Biome check / check and fix |
| `pnpm test` | Unit tests (Vitest) |
| `pnpm build` | Production build into `build/`, then the budget check |
| `pnpm preview` | Serve the production build |
| `pnpm test:e2e` | Playwright against `pnpm preview`; run `pnpm build` first |
| `pnpm data` / `pnpm data:offline` | Rebuild the dataset from sources / from the local cache |
| `pnpm assets` | Regenerate map glyphs and coastline in `static/map/` |
| `pnpm exec impeccable detect src/` | Design rule check |

Before a commit: `pnpm check`, `pnpm lint`, `pnpm test`, `pnpm build`, and `pnpm test:e2e` for UI changes.

## Structure

```
src/lib/map/      map lifecycle, style, markers, camera, lock and orbit
src/lib/record/   the record of a selected site, the list of a shared point
src/lib/hud/      panels on top of the map: search, filters, readout and log
src/lib/list/     the table of the list view
src/lib/facility/ pages of the sites: text, outline, structured data, correction links
src/lib/read/     frame of the pages without JavaScript
src/lib/seo/      head of every page
src/lib/state/    address, filter, session log, preferences
src/lib/data/     shared schema, labels, loaders, search and its worker
src/lib/styles/   tokens, base styles, fonts
src/routes/       pages
pipeline/         data scripts and test fixtures
data/             curated facts, permanent ID map
static/data/      generated dataset, never edited by hand
static/map/       generated map assets, never edited by hand
scripts/          build checks and asset generation
tests/e2e/        Playwright tests
```

## Architecture rules

- `src/lib/map/` exposes a small typed API (`src/lib/map/types.ts`). Components never touch the raw MapLibre object. The map library loads lazily, after first paint.
- Colors are written only in `src/lib/styles/tokens.css`. CSS uses `var(--x)`; map code reads the same file through `src/lib/map/colors.ts`.
- The URL is the source of truth for shareable state: the camera in `#map=`, written by the map; the selected site in `lock=<id>` and the filter in `operator=`, `country=`, `status=` and `precision=`, written by the page. All of it goes through `src/lib/state/hash.ts`. These names are a public contract.
- `/` and `/list` read the same address and share `src/lib/state/`. The list loads no map code.
- `/dc/<slug>` and `/about` ship no JavaScript (`csr = false`). A site is one HTML file: use a universal `load` behind `import.meta.env.SSR`, because a server `load` adds a `__data.json` to each of 6,000 pages. Links to them need `data-sveltekit-reload`.
- `SITE_URL` and `REPO_URL` come from `src/env.ts`. Never write either address in code.
- Every line of the session log is something that happened. The page writes it; components do not.
- `src/routes/+page.svelte` owns the selection. The map reports a choice and is told what to select; it never opens a record itself.
- Only `building` and `address` are locked. `city` and `country` are marked, without reticle, orbit or highlighted building.
- The pipeline never runs in the browser, and app code never imports from `pipeline/`.
- `src/lib/data/schema.ts` is the one data schema, shared by pipeline and app.
- IDs and slugs are permanent. `data/ids.json` is append-only; a removed site keeps its entry and its page.
- `data/withheld.json` lists records left out on request. Never publish one of them again, also not in a test or a summary.
- The Content Security Policy has no `unsafe-inline`: no `style=""` attributes and no Svelte `style:` directives in prerendered HTML.
- Source text is untrusted. Never use `{@html}` for it, except as JSON-LD with every `<` written as `\u003c`. Link only to `http` and `https`.
- No React, Tailwind, component library, Three.js, deck.gl, state library or backend.
- Import with the `#lib/` alias and the file extension. Scripts run directly in Node, so use erasable TypeScript only.
- Installed packages win over memory: check the `.d.ts` in `node_modules` before using an API.

## Data rules

- Allowed: OpenStreetMap (ODbL), Wikidata (CC0), and facts operators publish themselves, in `data/curated/` with a source URL and access date per entry.
- Forbidden: PeeringDB, commercial directories such as datacentermap.com or Baxtel, the `Ringmast4r/Global-Data-Center-Map` dataset, private knowledge and leaks.
- No physical security details.
- Never guess. Unknown stays empty. Never state a location more precisely than its source does.
- No fake data or placeholder copy, in the interface or in committed files. Test fixtures come from real responses.

## Commits

- Conventional Commits, checked by commitlint. Lowercase imperative summary, no period, 72 characters at most.
- Types: `feat` `fix` `perf` `refactor` `style` `docs` `test` `build` `ci` `chore` `revert`. `style` means code formatting; a visual change is `feat` or `fix`.
- Scopes, optional: `map` `hud` `search` `record` `data` `pipeline` `a11y` `seo` `deps` `release`.
- One logical change per commit, on a short-lived branch from `main`. Pull requests are squash-merged.
- Committing locally is fine. **Ask before** creating the remote repository, pushing, deploying, publishing a release or spending money.
- release-please owns versions, tags and `CHANGELOG.md` from 0.4.0 on. Never edit them by hand. `1.0.0` needs the owner's approval.

## Skills

Skills live in `.claude/skills/`, which is not committed. Read a skill's `SKILL.md` before relying on it.

- Design: `impeccable`, the only design authority. Do not add a second one.
- Map: `maplibre-v6-migration`, `maplibre-source-wiring`, `maplibre-cartography`, `maplibre-fonts-glyphs`, `maplibre-pmtiles-patterns`
- Framework: `svelte-code-writer`, `svelte-core-bestpractices`
- Web quality: `performance`, `core-web-vitals`, `seo`
- Browser: `playwright-cli`

Reinstall. The first command restores the commits pinned in `skills-lock.json`; Impeccable has its own installer:

```bash
npx skills install -a claude-code
pnpm exec impeccable install --scope=project --providers=claude
```
