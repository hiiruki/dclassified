# Toolchain benchmark: Biome to Oxc

Measured on 2026-12-31 from the `chore/oxc-toolchain` branch against `main` at
`bc0b4d0` (`1.5.0`). Local machine: Apple M2, 16 GB RAM, macOS 27.3.1 (arm64), Node
`v26.14.0`, pnpm `12.30.1`.

Local timings are wall-clock time for the whole command, including pnpm's startup.
Each fast command ran one warm-up and five measured runs; the table reports the
median. Build timings are two full runs each because every run copies the local
`static/` preview assets and regenerates the static site. GitHub Actions timings are
from the repository's own successful workflow runs.

## What changed

| Area | Before | After |
|---|---|---|
| Lint and format | Biome `2.6.12` (`biome check .`) | Oxlint `1.100.0` + Oxfmt `0.85.0` |
| Type check for Node scripts | TypeScript `7.1.2` (`tsc --noEmit`) | `tsrs` `7.1.0` (`--noEmit --fast`) |
| `.svelte` type check | `svelte-check` `4.8.2` | unchanged |
| Parser, transformer, minifier, resolver | Vite `8.4.6` / Rolldown `1.6.0` (Oxc already in use) | unchanged |
| TypeScript script runner | Node `v26.14.0` built-in type stripping | Node built-in; `oxc-node` trialled and rejected |
| Released dependency count | `@biomejs/biome` in devDependencies | removed; `oxlint`, `oxfmt`, `tsrs` added |

## Local commands

| Command | Before | After | Change |
|---|---:|---:|---:|
| Lint and format check (`pnpm lint`) | 335 ms | 176 ms | -159 ms (-47%) |
| Format check only | 247 ms | 108 ms | -139 ms (-56%) |
| Type check (`pnpm check`) | 2,269 ms | 2,112 ms | -157 ms (-7%) |
| Unit tests (`pnpm test`) | 2,731 ms | 2,598 ms | -133 ms (-5%) |
| Type check `tsconfig.node.json` only | 215 ms | 142 ms | -73 ms (-34%) |
| `svelte-check` only (unchanged tool) | 1,706 ms | 1,593 ms | -113 ms (-7%, noise) |
| Production build (`pnpm build`) | 80.230 s / 83.579 s | 79.131 s / 78.584 s | about -3 s (-4%) |

The before lint command ran Biome's combined lint and format check. The after lint
command runs Oxlint and Oxfmt's format check, so the comparison is like for like.
Small type-check and test variations are partly run-to-run noise; the toolchain
change does not touch Vitest.

### Trialed and rejected

`@oxc-node/cli` `1.3.0` runs TypeScript directly on Node, but Node 26 already strips
types natively and was faster on this repository:

| Script | Node | Oxc-node | Result |
|---|---:|---:|---|
| `scripts/check-budget.ts` | 304 ms | 393 ms | Oxc-node +89 ms |
| `scripts/social-images.ts` | 11.263 s | 11.520 s | Oxc-node +257 ms |

Oxc-node was removed from `devDependencies`; the production build scripts keep
`node`. Oxc's parser, transformer, minifier and resolver are already the engine
under Vite 8 / Rolldown (`build.minify` defaults to `oxc` for the client build), so
no additional dependency is needed for those.

Oxlint type-aware checks (`--type-aware --type-check`) were also evaluated and are
not enabled: the root SvelteKit config uses the content mapper, and the pipeline
config is separate. `svelte-check` remains the full project type check.

## GitHub Actions

### Before Oxc

| Run | Event | Verify job | Deploy job | Workflow wall time |
|---|---|---:|---:|---:|
| `52866592677` | push `main` (release 1.5.0) | 943 s (15m43s) | 133 s (2m13s) | 1,091 s (18m11s) |
| `52855799775` | PR #21 preview | 774 s (12m54s) | 186 s (3m06s) | 973 s (16m13s) |
| `52858380081` | release PR #22 preview | 757 s (12m37s) | 126 s (2m06s) | — |

The release PR run is the duplicate deployment this branch removes: merging a
release PR currently deploys a preview before merge and then deploys production on
the merge to `main`. The deploy job on that release PR took 126 seconds.

Inside the baseline main verify job: lint 1 s, check 4 s, tests 6 s, build 80 s,
Playwright 665 s, Lighthouse 118 s. The Oxc toolchain only affects the small
lint/check steps; most of the CI wall time is Playwright and Lighthouse.

### After Oxc

GitHub Actions result for this branch:

| Run | Event | Verify job | Deploy job | Workflow wall time |
|---|---:|---:|---:|---:|
| _pending_ | PR preview | _pending_ | _pending_ | _pending_ |

## Release deploy fix

`.github/workflows/ci.yml` now skips the preview deploy job for
`release-please--` pull requests while still running their checks. Merging the
release PR to `main` still runs the single production deploy. This removes the
release preview deployment that took 2m06s in the baseline release run; it does not
change production deploy time and does not skip any checks.

## Notes

- Nothing in this migration was applied to production from this branch.
- The Oxc toolchain is local to this branch and still needs the pull-request CI
  result after it is pushed.
