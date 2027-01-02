# Decisions

What was chosen and why, two or three lines each. Newest last.

## 2026-12-27: camera in the URL uses MapLibre's own hash

The camera is `#map=zoom/lat/lon/bearing/pitch`, written and restored by MapLibre, so there is no sync code to maintain. Filters and the locked target will be further hash parameters later.

## 2026-12-27: a fact is a list of sourced claims

Each fact holds claims of value, source URL and access date. The first is displayed and the rest are kept, because sources disagree. An empty list means no public record.

## 2026-12-27: cloud regions are `kind: region`

Operators publish cloud regions without naming the buildings. A separate kind keeps a region from being presented as one data center.

## 2026-12-27: permanent numeric IDs with a slug suffix

Every site gets a number that is never reused, and its slug ends in that number. Names and operators can change without breaking a public URL.

## 2026-12-27: generated data is committed

The pipeline output in `static/data/` is in Git, so a data refresh is a pull request with a reviewable diff. The build needs no network access to data sources.

## 2026-12-27: attribution is static HTML in the HUD

It replaces the MapLibre attribution control, so it is present before WebGL starts and when tiles fail. Changing the tile provider means checking that line by hand.

## 2026-12-27: agent skills are not committed

Only `skills-lock.json` is in Git; it pins source and commit for each skill. This keeps third-party instructions out of the repository and its diffs.

## 2026-12-27: `--water` token added

The map needs the sea to read as different from land. `--water` is one step below `--ground` and is used by the map only.

## 2026-12-27: `@sveltejs/ts-content-mapper` for type checks

TypeScript 7 needs this package for `svelte-check` to understand `.svelte` files. It is a development dependency only.

## 2026-12-27: no Impeccable detector waivers

The near-black theme, map glow and monospace type are allowed in `DESIGN.md`, but none of them produces a detector finding in 4.13.21. A waiver would silence nothing today and could hide a real problem later, so there is no `.impeccable/config.json`.

## 2026-12-27: the total counts data centers and cloud regions

The total counts every marker: mapped data centers and published cloud regions. Operators publish 493 entries by city or country only; some of them are certainly also mapped. Uncertain pairs stay in `data/review.json` instead of being merged.

## 2026-12-27: state-only regions use `country` precision, counties use `city`

Many regions are published as a state, such as "Virginia". Placing them in a city would be a guess, so they sit on the country's center point. A named county has its own point and counts as `city`.

## 2026-12-27: a campus is its buildings

A tagged area with several mapped sites inside is not published as a site of its own. Its buildings take the campus operator when they name none, and that claim links to the campus.

## 2026-12-27: OpenStreetMap power tags are not read

`it_power`, `input:electricity` and `data_center:power` have no definition on the OpenStreetMap wiki, so they cannot be shown as IT capacity. Capacity stays empty until an operator's own figure is curated.

## 2026-12-27: country by point in polygon, Natural Earth map units

Only the map units separate Guadeloupe, Réunion and similar territories. Borders are drawn as controlled. An `addr:country` tag wins within 2 km of a border, and curated entries name their own country.

## 2026-12-27: glyphs built in plain Node

`scripts/build-assets.ts` makes the glyph PBFs from the font outlines without a native toolchain. Noto Sans Mono fills what Sometype Mono lacks: Greek, Cyrillic and most Vietnamese letters. Other scripts use the style's `font-faces`, because a missing glyph range logs a failed request per label.

## 2026-12-27: pitch follows zoom

The map is flat up to zoom 4.5 and reaches 62° at zoom 10, on every way of zooming. A tilt by hand wins until the visitor returns to the world view.

## 2026-12-27: failed tiles are retried by name

MapLibre never asks again for a tile that failed. The map retries every 15 s and when the browser comes back online, so an outage ends without a reload. While the provider answers other requests, one tile is retried four times at most.

## 2026-12-27: country names are English, other places are local

The interface is English. Cities and towns keep the Latin form of the name on their signs, countries use the English name.

## 2026-12-27: `404.html` from the static adapter

Without one, Cloudflare Pages answers a missing file with the home page, status 200 and a year of caching for hashed paths.

## 2026-12-27: one CSP exception by hash

SvelteKit writes one inline style on its route announcer. Its exact hash is allowed in `style-src-attr`; `unsafe-inline` is not.

## 2026-12-27: Total Blocking Time only warns in CI

CI runners draw WebGL on the processor, which inflates the number. Layout shift, loading, accessibility and best practices fail the run.

## 2026-12-27: Lighthouse CI and wrangler are not dependencies

Both run at a pinned version when they are needed. That keeps the lockfile small. wrangler is installed in a step that cannot see the deploy token.

## 2026-12-27: Data Center Map is not a source

The owner asked for data from datacentermap.com. Its terms of use forbid scraping, copying by hand into another database, and getting around its bot protection, and its data could not be republished under the ODbL. Coverage comes from operators' own facility lists instead, each fact with a link to the operator's page. A written license from Data Center Map that allows open redistribution would change this.

## 2026-12-27: clicks never fly outward

A city or country marker stops being clickable once the camera is as close as its location is known. A click that throws the visitor back out reads as a fault.

## 2026-12-28: which operator websites are used

An operator's own facility list is used only when its website terms do not ban automated reading or links, do not claim the compilation, and do not limit the site to personal use. A 403 or a bot check also means no. Equinix, NTT, Vantage, STACK, ST Telemedia, AirTrunk, NEXTDC, QTS, DataBank, Iron Mountain and others are left out for that reason and appear only as far as OpenStreetMap has them. Written permission from an operator changes this for that operator.

## 2026-12-28: owning a building is not operating it

`operator` needs a page that says so, or an operator's own list that names no other company. Fifteen Keppel sites that are leased out or shown only as property were left out.

## 2026-12-28: the tile host can turn visitors away

OpenFreeMap sits behind Cloudflare, which sometimes answers an address with many requests with a bot challenge (403). A map cannot solve one. The page then shows `no-tiles` and retries every 15 s; in tests it came back after 31 and 46 s. If this reaches real visitors, point `TILES_URL` at another host or at our own copy of the tiles.

## 2026-12-28: any input ends the orbit, only the button starts it again

A camera that starts turning by itself while someone looks around is a fight for the controls. Pausing in the record also satisfies WCAG 2.2.2.

## 2026-12-28: the selected site is `lock=<id>` in the address

The ID never changes and is short; a slug would have to be looked up in the record first. A shared link restores the camera as it was and does not fly. The address holds the destination as soon as a flight starts, so a reload on the way opens on the site. An unknown ID is dropped.

## 2026-12-28: panels never pad the map

The camera turns so that the selected site appears in the free part of the screen. Gestures keep their meaning and closing a panel moves nothing. The map therefore writes `#map=` itself: the link stores where the site is, not how the panels of one screen pushed it aside.

## 2026-12-28: how close a lock goes, and how high the building is

The building fills about 55% of the shorter free side, between zoom 14.5 and 18. Without an outline the zoom is 16.5. The height comes from the map tiles when their building clearly is the same one, otherwise it is drawn 5 m high. No height is ever shown as a number.

## 2026-12-28: coordinates are as exact as the location

5 decimals for a building or address, 2 for a city, 1 for a country, also when copied.

## 2026-12-28: "other claims", not "disagreements"

Most differing claims are parts of one campus or another spelling. The record counts them and shows each with its source.

## 2026-12-28: no Telehouse list

`telehouse.net` forbids republishing and belongs to the same group as `telehouse.com`. The owner decided to leave both out. Telehouse sites mapped in OpenStreetMap stay.

## 2026-12-28: every shared point is one marker

Also for exact places: five Cologix sites stand in one building, and only one of them could be clicked. The marker is filled, with a ring and the count, and opens the list.

## 2026-12-28: the locked building shows through others

It is drawn before the other buildings, so a tower in front dims it but does not hide it.

## 2026-12-28: the filter is part of the address, by name

`operator=<name>&country=DE&status=construction,planned&precision=building`, next to `map` and `lock`. Operators have no permanent ID, so the displayed name stands in the link; a name nobody carries any more is dropped. One operator and one country at a time keeps the controls native.

## 2026-12-28: the key is the filter

The rows that explain shape and fill are also what one filters by, with the number of sites each would lead to. A panel of its own would have covered more of the map. Nothing checked means any, so one click isolates a status.

## 2026-12-28: filtering moves nothing

Neither the camera nor the selected site changes with the filter. Choosing an operator or a country in the search does move the camera, because that is a request to go and see. It shows exactly the number of sites its row named, so it replaces the filter.

## 2026-12-28: cities can be found but not filtered

Fewer than half of the sites name their city. A city filter would hide the others that stand right there. Search moves the camera to the city's sites and leaves everything around visible.

## 2026-12-28: old links follow their site

The site index lists retired IDs. A link to a merged site opens the one that stayed; for one that left every source the page says so, with the date.

## 2026-12-28: `/` can be turned off

WCAG 2.1.4 asks for it, because speech input can trigger single keys. The switch is in the search dialog and is kept in this browser only. `Ctrl/Cmd+K` always works.

## 2026-12-28: no frame rate in the readout yet

It belongs to the performance mode, which comes with adaptive quality in 1.0.0.

## 2026-12-28: a country's view may leave out one site in a hundred

One site in Hawaii put half the Pacific on the screen. From 100 sites on, up to 1% that lie beyond the widest gap are left out of the view, if the rest then appear at least one and a half times as large. The count and the markers still include them.

## 2026-12-28: exact matches before typos in the search

Typing errors are tried only when the words as typed find fewer than 10 matches, and never in words with digits: `IAD39` must not find `IAD38`. "Data center" is ignored beside other words. Initials find an operator, as in AWS.

## 2026-12-28: MiniSearch in a worker, loaded on first use

The words are indexed in the browser from `index.json` and `search.json`. A prebuilt index would be larger to download than the words, and a query takes a few milliseconds.

## 2026-12-28: without WebGL2 the map page moves on to the list

It replaces its place in the history, so the back button does not return to a page that cannot work. The list says why it is shown.

## 2026-12-28: MapLibre's "Max vertices per segment" warning is harmless

It counts ten vertices per point before drawing. A few ocean outlines exceed the limit on paper; measured segments held 25,920 of 65,535 at most, and nothing is cut.

## 2026-12-28: a site is one HTML file without JavaScript

SvelteKit writes a second file per page as soon as a server `load` exists, which would double 6,000 files. The pages use a universal `load` that reads the records only while building, and `csr = false`. The build check fails if a second file appears.

## 2026-12-28: public address and repository are configuration

`SITE_URL` defaults to `https://dclassified.hiiruki.moe`, `REPO_URL` to the repository the pipeline already names in its User-Agent. Both can be changed without touching code. `dclassified.pages.dev` serves the same files, and its canonical links lead to the first address, so search engines list one site.

## 2026-12-28: pages that say nothing are not indexed

A site without a name and an operator, a removed, a merged and a withheld one keep their page but carry `noindex` and are not in the sitemap. 672 of 6,014 active sites are left out for that reason.

## 2026-12-28: link previews are drawn at build time

They show today's number of sites and the sites themselves, so they would change with every refresh. Committed, that would be 128 changed binary files a week. The build draws them with the Chromium the tests already need.

## 2026-12-28: "© OpenStreetMap" is enough

The attribution guideline of the OpenStreetMap Foundation accepts it by name when it links to openstreetmap.org/copyright. The short form keeps all credits and "About" on one line at 390px. Images that cannot carry a link print the address.

## 2026-12-28: corrections stand at the end of the record

One reads a fact before correcting it, and on a phone nothing may push the facts down. Sites from OpenStreetMap are corrected there first, because the refresh reads it anyway. Everything else goes through a form that asks for a public source.

## 2026-12-28: "Copy link" is the view, the page is the site

The first keeps camera and lock, the second is the permanent address. The message after copying says which one it is.

## 2026-12-28: a withheld record is matched first, then dropped

Its elements are read and matched like all others, and then the whole site is left out. Not reading them would publish the site again from its other source. A missing `data/withheld.json` is an error, because an empty default would undo every request. The build fails while a withheld record is still in the published data, because the entry alone changes nothing.

## 2026-12-28: structured data claims no more than the page

A site is a schema.org `Place`. It has a position only when the exact place is known, because the center of a city is not where the site is. The `Dataset` on the about page names no creator, since nobody has said who that is.

## 2026-12-28: link previews count what they name

The number includes 418 cloud regions, so the text says "data centers and cloud regions" where a country has any. The picture is framed on the large parts of a country; one site each in Hawaii, the Canaries and Okinawa is counted but outside.

## 2026-12-28: the weekly refresh runs in two jobs

The first reads the sources and runs the checks without any right to write. The second may write, but installs nothing and runs no code of the repository, and only data files pass its filter. A person starts the checks of the pull request and reads the summary. A personal token would save that click and be a secret to keep.

## 2026-12-28: "Operating, as far as mapped"

OpenStreetMap marks what is planned or being built, not what operates. For 4,625 sites "operating" is only the lack of such a mark, so the record says so instead of crediting the source with a fact it does not state. Markers and filters keep the plain word.

## 2026-12-28: the changelog up to 0.4.0 is written by hand

release-please can only read commits that are pushed, and the local history is squashed before the first push. So the four milestones are written down once, in its format, and it adds every later release above them.

## 2026-12-28: the published history starts with 0.4.0

The local history before it contains an operator list that must not be republished, so `main` was squashed before the first push.

## 2026-12-29: directories are listings like operators' own

PeeringDB, Data Center Map and Baxtel list sites, so a listing is a source record with its own ref (`peeringdb:fac/123`, `datacentermap:123`, `baxtel:slug`), an `address` precision, and every fact linked to its page and the day it was read. They live as snapshots in `data/directories/`, because the crawls take long and depend on a browser. The weekly refresh reads the snapshots and does not run them. Extra facts (description, year built, PUE, utility, lot size, counts) are optional claims, shown only when a source gives them. Fields a listing does not have stay empty, and listings without a position or a country are left out.

## 2026-12-29: listings join per site before they meet the map

Directories repeat each other and OpenStreetMap. Phase one matches curated records to mapped sites as before. Phase two groups directory listings per site (same country, close, compatible codes, names and operators) into one joined listing, then matches that group against mapped sites; a mapped building accepts several directory claimants only when they describe that same site (`together`). A group no mapped site takes still collapses into one site. Preference order is curated, OpenStreetMap, PeeringDB, Data Center Map, Baxtel for positions and trust.

## 2026-12-29: site pages are uploaded to R2

Cloudflare Pages Free holds 20,000 files and the directories take the site count past that. `pnpm build` still writes one HTML file per site; the deploy job uploads `build/dc` to the R2 bucket `dclassified-dc` and deploys Pages without it. A Worker (`workers/dc-pages.js`) on the route `dclassified.hiiruki.moe/dc/*` serves those pages from R2 with the same headers. Pages keeps the map, list, about, assets and data files. The file budget counts Pages files only; `dclassified.pages.dev` has no site pages. The site index budget rose from 400 KB to 800 KB gzipped for the larger dataset.

## 2026-12-28: a text never says that something is not public

It says what is not on record or what the sources do not name. Some operators do name the buildings of a cloud region, some sites have a published address without a position, and a missing operator is often known elsewhere. `NO PUBLIC RECORD` stays the label of an empty field, and "Exact building not published" the notice of a city-level site without an address.

## 2026-12-29: full Data Center Map profiles and Baxtel photo pass

All 13,145 Data Center Map facility profile pages are cached and applied to the directory snapshot, adding capacity (4,739 entries), PUE (881), year built (4,050), tier (2,417), certifications, technical details, conveniences and security where published. The Baxtel photo pass covers all 12,364 active listings: 1,013 listings publish photos (1,608 URLs); 1,595 files were downloaded, 170 URLs were dropped because the CDN refused them with 403. The full Baxtel crawl and photo caches live under `pipeline/.cache/directories/`. Large detail files are split into numbered parts so the largest file stays under 20 MiB; `details-index.json` maps split site IDs to their file. Local preview photos and logos remain in `static/` but are excluded from git.

## 2026-12-29: profiles, operator pages and change tracking

`profile.json` holds the filterable facts separately from `index.json`, because the index is
already near its 800 KB budget. Lists and maps load both. Operator pages exist for operators with
at least two active sites; one-site operators keep only the site page. Country and operator JSON
files are light records for research and exports. `data/changes.json` records the baseline import
and each later run's added, removed and changed sites; a run without changes adds nothing. Site
pages show grouped public security facts, nearby sites within 500 m or at one address, and the
sources of every claim. The timeline page groups sites by published year built.

## 2026-12-29: Data Centre Info and operator logos

The owner asked for the Data Centre Info dataset because its records carry design power,
technical space, tier, year opened, certifications, connectivity, technical details and
sustainability that other directories leave out, and for Datacenters.com as the source of operator
logos (its facility images are mostly not real photographs). Data Centre Info listings join the
directory sources as `datacentreinfo:<slug>`, after PeeringDB and before Data Center Map for trust
and positions. Its coordinates come from OpenStreetMap's Nominatim search: an address result is
`address` precision, a city result `city` precision, and `location.source` names the OpenStreetMap
element; cities already in the dataset reuse their city-precision centre. Its extra facts are
optional claims, like the other directories', and include PUE and security details because the
project is also used by law enforcement. Operator logos are
operator-level, so they live in `data/logos.json` and publish as `static/data/logos.json` keyed by
operator name, never inside every facility record. Both are mirrored into the `dclassified-dc` R2
bucket (`/logos/...` served by the same Worker as `/photos/...`). The Data Centre Info snapshot
holds all place pages in its sitemap; the remaining pages were fetched through free HTTP proxies
after Cloudflare blocked the host IP. Its capacity data comes from the source's design power and
PUE fields, and Data Center Map's cached detail pages add capacity, PUE, year built and security
facts for the listings they cover.

## 2026-12-29: year built is cumulative, and the map has a timeline

`built=YYYY` now means built in or before that year. It keeps every existing link readable while
making the map timeline show growth instead of isolated annual cohorts. The timeline slider and
play button write the same parameter as the `Built by` filter; sites without a year are counted
separately and never silently treated as old sites. The timeline page, list, map and operator
year links all use the cumulative meaning; a site record still shows its exact year.

## 2026-12-29: clusters open an inspector

A cluster click opens the record panel instead of flying away. The panel counts only known
capacity and says how many sites publish it, lists the leading operators and countries, and shows
up to five largest sites. `Zoom into cluster` performs the old fly-to-expansion action. Cluster
leaves come from MapLibre's source; its cluster properties are the fallback when leaves cannot
be read.

## 2026-12-29: nearby lines use only the map index

The map index has no addresses, so relation lines never claim "same address". Exact sites within
500 m get a dashed line and endpoint dot labelled `same point`, `within 30 m` or `nearby · N m`.
Only exact target sites get lines; city and country points do not pretend to know a neighbour.
Lines are limited to eight and use the same selection callback as markers.

## 2026-12-29: adaptive quality and performance mode

Automatic quality measures rendered frame intervals. More than 20 ms for one second steps down in
order: pixel ratio, road glow, building distance, automatic orbit. Five seconds of frames at or
below 16.8 ms step one level back up. Gaps over 250 ms are idle time and do not count. Software
rasterisers (SwiftShader, llvmpipe) are detected and excluded from automatic stepping because
every frame is slow there; manual performance mode still works and shows FPS in the readout only.
Performance mode is stored in this browser, never in the URL or an account.

## 2026-12-30: country overview pages

`/country/<code>` is generated for every country file in `static/data/countries/` as a static page
with no JavaScript. The light country files supply the site count, precision distribution,
capacity/PUE/year-built coverage, and city totals. Operator names are resolved through
`static/data/index.json` to the displayed operator name used by filters, so each operator link
opens the matching filtered list and map. Top operators and cities are limited to ten; totals
and separate unnamed counts stay visible, and no missing value is treated as zero.

## 2026-12-30: map display, compare, measuring and nearby

The map display is one closed disclosure above the buttons: cluster labels by known capacity, a
site-density heatmap and a coverage grid for capacity, PUE or year built. The heatmap counts the
shown sites after filters with one point per site, sits below the coverage grid and fades out at
zoom 15; it says density, not capacity, because most sites do not publish capacity. Coverage cells
with no published value stay in the layer with `known: 0` and a separate no-data colour, so an
empty value never reads as zero. The filter only filters sites; cluster weight moved beside the
map controls. Advanced facts and the map legend are closed disclosures, opened automatically while
a facts filter is active.

`/compare` accepts up to four IDs or slugs in `?sites=`; `static/data/slugs.json` maps public slugs to
IDs only when a slug is present. The page loads the published index in the browser, keeps missing
facts as "No public record" and shows pairwise straight-line distances without a score. Site pages
and the record panel link to it.

Measure mode draws a dashed line between two clicked map points or sites, labels the straight-line
distance and bearing at the midpoint, and writes `measure=lat,lon;lat,lon` into the shared address.
A restored line recomputes the result from the saved points. Nearby sites come from the loaded
dataset with straight-line distance and precision, not a server request. Cluster inspection has a
`Show in list` action that scopes the list through the `sites=` hash.

On phones the masthead keeps only the site total, the timeline uses one row unless a year filter is
active, and the six map buttons use two columns. Notices on very short screens float over the map
instead of pushing the controls and attribution out of the viewport.

## 2026-12-30: my location asks only on a click

The map control for the visitor's location is off on every page load. Only a click calls
`navigator.geolocation.getCurrentPosition`, once, with high accuracy and a 15-second timeout; no
watcher starts and the position is not saved in the browser. A marker is one white dot with a
cyan ring and a `You` label, and the camera moves to it at zoom 15 or closer. Clicking again hides
the marker. A denied, timed-out or unavailable request leaves the control off and shows a notice
with the next step. The camera move is written to the shared link like any other map movement,
so a copied link carries that camera position.

## 2026-12-29: 1.0.0 accessibility audit

The built site and its interactive states (map, filter, timeline, cluster inspector, performance
mode, search, record, list, read-only pages) were checked with axe against WCAG 2 A/AA, 2.1 and
2.2 AA and best practices at desktop and touch sizes, with zero remaining violations. Keyboard
focus, 320px width, 200% zoom, reduced motion, no-WebGL and failure states remain covered by the
Playwright suite. The audit is a check of this build, not a permanent claim: new surfaces need
the same test.

## 2026-12-30: cluster clicks zoom again

Supersedes "clusters open an inspector". Clicking a cluster flies to its expansion zoom and center, as in the first release, and opens no panel. The inspector and its `Show in list` action are removed; `/list#sites=` still reads existing shared links.

## 2026-12-30: bounds, coordinates, countries and dated facts

The map control "Open visible sites in list" writes `bbox=west,south,east,north` and the current `map=` camera beside the active filter. The list filters to those bounds, supports wrapping across the antimeridian, exports only the bounded rows, and removes the bounds with `Clear bounds`. Search accepts `lat, lon` or hemisphere pairs and opens the nearby-sites panel at that point after clearing the filter.

`/countries` is a static, no-script index of the 195 country pages, sorted by site count, with capacity, PUE and year-built coverage shown as percentages. Site pages now show the access date of each source beside every claim, including capacity, PUE, year built and tier, instead of only listing general sources.

Quick-filter presets use `known=` and `missing=` facts beside the existing filter fields: exact buildings, operating with capacity, under construction, PUE unknown and year unknown. Map controls now have seven buttons; the visible-sites button sits between World view and My location.

## 2026-12-30: dataset statistics page

`/stats` is a static Read surface built at prerender time from `meta.json`, `quality.json`, `index.json`, `profile.json` and `slugs.json`. It shows the dataset as it is published: key totals, field coverage, location precision and status distributions, leading countries and operators, published capacity totals and size buckets, leading countries and sites by published capacity, opening-year buckets and PUE buckets. Capacity totals are sums of published values only, never estimates; named notes say so and missing facts stay outside the charts. All charts are square bars with visible counts and shares beside inline SVG, and the page loads no JavaScript. The stats page is in the primary navigation, sitemap and llms links.

## 2026-12-31: capacity circles, radius, campuses and provenance

The map display gains published-capacity circles: only shown sites with a published capacity are drawn, sized by MW with a legend and a coverage count; missing values are never drawn as zero. The year playback timeline already existed and stays unchanged.

`near=lat,lon,km` is a shareable straight-line radius filter for both the map and list. It uses the same haversine distance as nearby sites, draws a dashed `--notice` ring on the map, appears in the filter panel with a remove action, and stays in exports and links. Invalid or out-of-range values are ignored.

`/campus/<slug>` groups active sites sharing one normalized exact address within 1.5 km or positions within 30 m in one building. Grouping ignores city and country precision, includes removed records for context, and uses the lowest permanent site ID in the group as its slug; a campus page is not an operator campus claim. Campus pages are static, no-script and linked from site pages and the sitemap. Only groups with at least two active sites get a page so the free file budget holds.

`/sources` is a static provenance summary with no script: claims by source family and field, sites with multiple claims, top cited domains and latest access dates. It complements `/quality` (field and source coverage) and `/stats` (dataset distribution). Field-level source links and access dates remain on each site page.

## 2026-12-31: compact map record, full sources on the site page

The map record panel is a compact value-only summary in three boxes: Site, Place and Published facts. The operator logo sits inline beside the operator value; source citations, other claims, long detail lists and the correction block are not repeated there. A `Site page` action opens `/dc/<slug>`, which keeps the complete record with every claim, source URL and access date. On desktop the record column now takes the full height beside the map controls instead of sharing that column with the controls, so the summary is visible without a small inner scroll.

## 2026-12-31: fuller map record, anchored map tools, compact timeline

The map record keeps its no-citation rule while showing every value the facility record already has: Site, Place, Published facts and More details (description, certification, connectivity, technical, sustainability, conveniences, security and last checked). The panel scrolls independently; `Site page` remains the place for every source URL and access date.

Map display and map buttons now share the bottom-right corner row and stack above that row on wide screens. They no longer sit beside the record panel, so they do not appear to float in the middle of the map when the panel is closed or open. On short wide screens the display menu becomes an icon-only control so the tools still fit one row.

The year-built timeline starts closed. Its compact toggle shows `Any year` or the active year, and sits at top center on wide screens where that area was empty. Opening it reveals the play button, slider and dated summary.

## 2026-12-31: Oxc toolchain and one deploy per release

Oxlint and Oxfmt replace Biome for linting and formatting, and `tsrs` checks
`tsconfig.node.json`; `svelte-check` remains the `.svelte` type checker. Vite 8 already uses
Oxc's parser, transformer, minifier and resolver through Rolldown. The experimental `oxc-node`
runner was measured but not adopted because Node's built-in TypeScript support was faster. See
`BENCHMARK.md` for the before and after numbers.

Release pull requests skip the Cloudflare Pages preview job. Their checks still run, and merging
them to `main` deploys production once instead of deploying a preview before the merge.

## 2026-12-31: Data Center Map status, details and capacity by status

Data Center Map profile pages publish a lifecycle stage, but the crawl had not imported it, so
every listing defaulted to operating. The detail apply script now maps stage `0` to planned, `1`
to construction and `2` to operating, and drops uncertain, canceled and decommissioned listings
instead of showing them as active sites. The current snapshot keeps 13,038 entries; New Era Energy
Lea County is planned with its 7,000 MW figure. The snapshot also imports published lot size, area
details, WUE and the remaining standards, so the site page has the same building and compliance
facts as the directory page where those fields exist.

Capacity remains a source-published figure, not an operational measure: planned and under-construction
sites can publish fully built-out capacity. `/stats` therefore labels capacity by status and adds
status to the largest published capacities list. The dataset totals are 25,904 active sites after
dropping listings with a non-active lifecycle stage.

## 2026-12-31: city pages, share cards, feed, lightbox and print

- City pages live at `/city/<country>/<city>` and group active sites by the city on record. The slug is lowercase ASCII of the city name; collisions inside one country get a numeric suffix. Pages show precision, coverage, top operators and up to 50 largest published capacities, and link a `city=` filter on the map and list. City pages are uploaded to R2 with the site pages because 5,000 of them would exceed the Pages file budget; the Worker route `/city/*` serves them.
- Indexed site pages point `og:image` at their own 1200×630 WebP card under `/og/<slug>.webp`, drawn at build time from the site's name, operator, place, status, published capacity and precision. Other pages keep the per-country PNG map. Cards and city pages are R2 uploads and excluded from the Pages file count; the Worker routes `/og/*` and `/city/*` serve them.
- `/new` lists sites recorded as added by a dataset refresh, and `/changes.xml` serves the latest 100 changes as Atom. Every page advertises the feed with `<link rel="alternate" type="application/atom+xml">`. When there are no additions yet, the page says so and points at the baseline date.
- `/dataset` documents the published JSON files, schema, license and refresh date.
- Site photos open in a `:target` lightbox with a close link and source credit; the pages still ship no JavaScript. The print stylesheet keeps every section, hides actions and the lightbox, gives the layout one column and prevents rows from breaking across pages.
- `known` and `missing` support `tier` and `security` beside capacity, PUE and year; quick presets add `Tier recorded` and `Security recorded`.

## 2026-12-31: adaptive operator logos and blueprint share cards

Operator logos are now one uniform format: trimmed 512 px WebP with a transparent ground. The
colour variant keeps the original artwork; the monochrome mask is white-on-transparent and is
tinted with CSS so it sits on any surface, including inverted on paper. Both variants share one
bounding box, so a style switch is a path change only. The old 160 px PNGs are archived outside
git under `pipeline/.cache/directories/logos-original/`; the original high-resolution provider
files are re-fetched from `data/logos.json` so blurry copies are replaced with HD renders.

Site share cards keep their 1200×630 WebP size but are redrawn as a blueprint sheet: faint grid,
dimensioned server rack elevation on the right, wordmark and record label at top, the site name
and operator with its monochrome logo, then the status marker, published capacity, precision and
domain. Cards are rendered in the same Chromium canvas workers; the logos are served from a
local loopback HTTP server during the build, so the build still works without network access.

## 2026-12-31: expanded logo catalog, adaptive variants and share-card details

The logo catalog now merges two public sources: 2,367 Datacenters.com providers in
`data/logos.json` and 1,873 Baxtel company pages in `data/logos-baxtel.json` (companies not yet
matched to an operator in the dataset are kept too). The Baxtel crawler reads only company pages
with a generic user agent, no referer and a low request rate; nothing points back to this domain.
Every original is re-fetched at full resolution and written as two trimmed 512 px WebP variants
with the same bounding box and transparent ground: the white monochrome mask under
`/logos/operators/<slug>.webp` and the original colours under `/logos/color/<slug>.webp`.
Faint masks are contrast-stretched so thin marks stay legible after downscaling. The original
160 px PNGs remain archived outside git under `pipeline/.cache/directories/logos-original/`.

Matching now handles dotted legal forms, joined spellings (`OVHcloud`), an explicit alias list and
brands with parenthetical names; 3,734 operators match a logo (up from 2,006), leaving 4,461 sites
under an operator without one (down from 9,184). On the site, operator pages, map record and
search, logos use the mask directly with `.logo-mark`, tinted by CSS and inverted on light paper
instead of sitting on a white box.

Site share cards carry the operator logo larger (up to 200×40 px), omit the operator name when
the site title already starts with it, and add a compact `Built`, `Tier`, `PUE` facts line when
those facts are published. The blueprint rack drawing and grid are unchanged.

## 2026-12-31: operator page facts

Facility pages on operators' own sites carry facts that the directories often omit. These facts
live in `data/operator-details.json`, keyed by the site's existing website URL, with the fetched
page as source and the read date. The crawler only reads a page URL that belongs to one site and
uses the operator's published values; the pipeline fills a field only when no earlier source has a
claim, so operator facts never overwrite a curated or directory value. The crawler uses a common
browser user agent, one request per host at a time with a short pause, and caches pages under
`pipeline/.cache/operator-pages/`.

## 2026-12-31: more operator pages, placeholder cleansing and data verification

The operator page crawl now takes every host with a unique facility page in the dataset (790 hosts,
2,743 pages on the last run; 711 pages with usable facts) rather than a short allowlist. It still
reads only pages that already appear as a unique website claim, with one request per host at a
time, a common browser user agent and a local cache; blocked sites are left empty rather than
bypassed. Operator-published values are placed in front of directory claims for the same field;
curated, OSM and other operator claims keep their place. The
pipeline skips test/example listings and drops placeholder operators before dedupe, which removes
three placeholder records and merges listings that were previously separated by placeholder names.
`pnpm verify:data` validates all schemas, counts, IDs, withheld refs, claims, photo files and both
logo variants; `scripts/sync-local-assets.ts` copies only referenced photos and logos into the
preview tree.

## 2026-12-31: operator page retries and datasheet facts

`scripts/operator-pages.mjs` now discovers every host with a unique facility page in the dataset
instead of a short allowlist, retries transient failures with backoff (`--retry-failed`) and
places operator-published values in front of directory claims. `scripts/operator-datasheets.mjs`
reads the datasheet PDFs linked from those operator pages, caches them and extracts only the
fields that are still missing or held by a directory snapshot. The pipeline applies datasheet
facts through the same precedence and `pnpm verify:data` validates both files.

## 2026-12-31: directory conflict cleanup

Fact fields (`capacityMw`, `pue`, `yearBuilt`, `tier`, `technicalSpace`, `lotSize`, `networks`,
`carriers`, `ixs`) now keep a single claim. Claims arrive ordered by source trust (operator and
curated first, then OpenStreetMap, then directories), so the first claim is kept and later
disagreeing directory claims are removed. `scripts/verify-data.ts` now fails if any of these
fields still carries conflicting claims.

## 2026-12-31: location checks from independent geocoders

`scripts/validate-locations.ts` checks site addresses against sources outside the directory
snapshots and operator pages: the US Census geocoder, the French BAN, postcodes.io for the UK,
the Esri ArcGIS World Geocoder, OpenStreetMap Nominatim and Photon/OSM; the official Google
Geocoding API is used only
when `GOOGLE_GEOCODING_API_KEY` is set. Google Maps itself is not scraped. Results and distances
live in `data/location-checks.json`. A site is corrected only when two independent address-level
geocoders agree within 100 m, the old position is a directory position or city/country precision,
and it is more than 150 m away from that agreement; the pipeline applies such a correction only
while the checked location is still the site's current one, and `pnpm verify:data` checks that a
correction was applied or skipped consistently. Mismatches stay visible as a verdict instead of
being silently overwritten. The current run covers all 16,774 address-bearing sites:
confirmed 7,028, corrected 257, mismatch 1,893 and unverified 7,596. The official batch
geocoders cover their countries, Esri ArcGIS (9,134 checks) and Nominatim (1,461 checks) cover
the rest, and Photon was used where its public endpoint answered. A facility whose correction is
already applied is checked against its recorded pre-correction position, so repeat runs do not
lose corrections. The cache lives under `pipeline/.cache/location-checks/`.

## 2027-01-01: duplicate buildings and operator detail pages

The dedupe pass now joins source records that describe one building even when their operator
spellings differ: identical names with compatible house numbers and street, shorter names
contained in a longer name at the same address, and very close records sharing an operator brand.
Curated entries, different site codes, different statuses and different house numbers are kept
apart; listed sites still go to `data/review.json` when the evidence is ambiguous.

`data/operator-details.json` may hold several entries for one website, each with its own source
page and access date, so facts from an operator's infrastructure and about pages stay cited to
the page that states them. The OmaData site in Surabaya was filled from
`https://www.omadata.com/en/infrastructure` and `https://www.omadata.com/en/about-us`; its two
duplicate listings were merged into ID 7904.

## 2027-01-01: operator gallery photographs

Facility pages may show photographs published on the operator's own site, not only directory
photographs. `OperatorDetailsSchema.photos` lists the official image URLs, the pipeline maps them
to `/photos/operators/<website-slug>/<n>.<ext>`, and `scripts/directories/photos.mjs` downloads
and uploads them with the rest of the photo cache. Exoscale's zone pages (all nine zones) and
OmaData's infrastructure gallery (11 photographs) are included; every claim keeps the official
page as its source and the read date.

## 2027-01-01: offline datasheet mirror in R2

The dataset links 910 external datasheet URLs from active records. The mirror keeps every URL in
`data/datasheets.json` and stores the 751 PDFs it could obtain in the `dclassified-dc` R2 bucket
under `datasheets/`, not in git; the remaining 91 are non-direct links and 68 return HTML. The
manifest records `/datasheets/<file>`, size and SHA-256, plus `resolvedUrl` for redirect or public
archive copies. The Worker route `/datasheets/*` serves the PDFs as `application/pdf`.
`scripts/datasheets.mjs`, `scripts/datasheets-browser.mjs` and `scripts/datasheets-wayback.mjs`
fill the ignored `pipeline/.cache/datasheets/` cache; browser retries use a normal session and
archive lookups use public Wayback snapshots, with no WAF bypass, proxy or identity rotation.

## 2027-01-01: 2D flat map

The globe can be replaced by a flat map. It uses the Mercator projection, the one the tiles are cut
in, and repeats the world sideways, so every site is on one screen and panning never ends at the
antimeridian. Framing, the count of sites in view and the world view use flat geometry in this mode,
because the rules of the globe would hide its far side. Switching while the whole world is in view
keeps the whole world in view, although the two maps need different zooms for that. Mercator
enlarges areas near the poles; that is accepted for a view that is about finding sites.

The camera looks straight down, north up, with
rotation, pitch and automatic orbit off. The 3D building extrusions and the locked building volume
are hidden; tile building footprints and their edges are drawn instead. Markers, labels, lock
framing, measuring, filters, search, timeline and panels keep working. The mode is a view state,
not a stored preference: `flat=1` in the address carries it, wins over any heading and pitch in
`map`, and survives the round trip to the list. Turning it off restores the globe and its automatic
3D pitch.

## 2027-01-01: a copied link shows the card of its site

"Copy link" in a record copies `/dc/<slug>?map#map=…&lock=…` instead of `/#map=…&lock=…`. A chat
program never receives what follows the `#`, so the old form always showed the card of the home
page. The Worker answers `?map` with a 302 to `/` for a browser, which carries the part after the
`#` along, and with the page of the site and its card for everybody else. It tells them apart by
`Sec-Fetch-Dest: document`, not by a list of bots; iMessage is the one exception by name. A browser
too old for that header stays on the page, which links to the map. The pages keep shipping no
JavaScript. The development and preview servers run the same Worker code. An address copied from the
address bar keeps the old form and the general card.

## 2027-01-01: a logo needs more than a shared word

Telin-1 showed the logo of neuCentrIX, and a check of the 746 logos matched by part of a name found
more than a hundred others that belonged to somebody else: the United States Postal Service had the mark
of Datacenter United. Initials no longer match, a shared part needs at least one word that is not
common to many companies, and an alias or an entry with the exact name always wins over a guess. A
wrong logo is worse than none, so a doubtful pair is left empty.

The same day the catalog gained about 1,200 logos, from PeeringDB organisations, official websites,
Data Center Map company pages and Wikidata. Then every published logo was looked at, old ones
included: about 160 showed a customer of the operator or could not be read, and were replaced or
removed. 5,152 of 6,603 operators have a logo.
The websites are now read in a rendered page, because most header marks are SVG, which the earlier
collector skipped. The mark of a new owner, a product or a landlord is not used for the operator.
Most of what is left has no public logo: property companies, project names and closed websites.

Masks are no longer made from transparency alone. A disc or tile came out as a blank shape, Ford and
NASA among them, so a sign enclosed by a filled shape is now cut out of it, and a mark on its own
tile is taken off the tile and cropped to itself. `READ_AS` and `CROPS` in `logo-masks.mjs` hold the
few marks these rules read wrong.

## 2027-01-01: expired domains are not a website

Four domains that sources still give as a site's website now show gambling or a sales page:
datasitecolo.com, dcnetwork.ru, gtndatacenter.com and neutralpath.net. For two of them the collector
had stored the new owner's text as the description of a site. The hosts are listed in
`data/lost-hosts.json`, and `pipeline/normalize.ts` drops the link whatever source gives it, and `pnpm verify:data` fails
on such a description.

## 2027-01-01: one deploy does not do the same work twice

A push took 29 minutes, and merging its release, which only changes the version, took 29 more. Four
things were repeated, and each now happens once:

- All 24,681 site cards were drawn in every build, seven of its eight minutes. `social-images.ts`
  now names a card after everything that shapes it and keeps it in `node_modules/.cache/site-cards`,
  which CI caches. Only cards whose facts or logo changed are drawn.
- Every site page, city page and card was sent to R2 in every deploy. `upload-dc-pages.ts` now lists
  the bucket first and skips what it already holds, by MD5. This also lets the deploy job upload the
  operator logos, which was a manual step.
- The browser tests ran one after the other, and again for a release. They now run in four parts
  beside Lighthouse, and a release whose parent passed them skips them.
- A newer push waited for the older one. It now replaces it, unless its tests have already started.

Two things went wrong before and are fixed by the same change: the preview of a pull request wrote
its site pages to the one R2 bucket, which is production, and a local build never kept its cards,
because the adapter empties `build/` first.

## 2027-01-01: site pages and cards are stored in packs

R2 is free up to a million writes a month, and the deploys of 30 and 31 December wrote 1.16 million
objects. Skipping unchanged files was not enough, because a change of the shared styles changes all
29,000 site pages. They now go into 1,024 packs for each of site pages, city pages and cards, so a
deploy writes 3,072 objects at most instead of 58,732. The Worker reads a whole pack for one page,
which costs one read as before. Reading a part of a larger pack would need two reads that have to
agree while a deploy replaces it. Another host was not worth a second account. [r2.md](r2.md) has the
numbers, the format and how to watch the usage.

## 2027-01-02: every field of the dataset was checked

After the logos and the gambling links, all 25,216 sites were searched for errors of every kind.
What was wrong came from rules, not from single records, so the rules changed and nothing in
`static/data/` was edited by hand.

- **Sites that swallowed others.** A code such as `DFW1` joined listings without looking at the
  operator, and more than 20 operators have a `DFW1`: one site held the listings of 21 companies, up
  to 41 km apart. Chains of small distances also swallowed campuses such as Equinix DC1 to DC15.
  Codes now count within one operator, a directory lists a site once, and two numbered buildings are
  never one. About 1,000 buildings came back.
- **Sites that were shown twice.** About 300 sites from operators' own lists stood beside the listing
  of the same building. They now join it by code or by name.
- **Buildings moved to the gate.** Two geocoders agree on a campus address, and agreed for each
  building of the campus, which put 172 buildings on 30 points. A shared address no longer moves a
  building, and neither does one without a number, where they agree on the middle of a street.
- **Sites in the wrong place.** Where a directory and a geocoder disagreed, a second geocoder was
  asked. That corrected 107 more positions, one of them by 480 km, and 19 sites went where two other
  directories agree. The two are ArcGIS and Nominatim. Photon is no longer asked: it reads the same
  OpenStreetMap data as Nominatim, so their agreement proved nothing.
- **Text.** HTML codes, broken letters, lists read letter by letter, about 1,200 descriptions that
  only say where to read more, and cities with a postcode or in several spellings.
- **Facts that cannot be true.** Open since next year, planned for a past year, a PUE of 1, a
  capacity of 2027 MW.
- **Websites.** 3,134 hosts were looked up. 70 no longer exist, and nine more than the four known
  ones belong to someone else or are for sale, among them a restaurant guide and a candy shop.
  `data/lost-hosts.json` holds both, and `pnpm hosts` looks again, because a domain that is free
  today can be a casino tomorrow.

`pnpm verify:data` fails on the last three, and it now runs in CI and before a data refresh is
proposed. It ran only by hand before, which is how the errors stayed.

A wrong merge hides a site and mixes two sets of facts, while a duplicate is only untidy. In doubt
two records stay apart and go to `data/review.json`.

## 2027-01-02: a missing footprint on a 404

A wrong address now shows two data center blocks and a hollow zero, like a missing building on the
plan, instead of a plain line of text. The 0 is dashed in `--fault`; the map and list links stay
next to the heading. Other errors keep the plain fallback.

## 2027-01-02: a lone OpenStreetMap point is not a data center

R74n Vault came from one anonymous OpenStreetMap node created in 2021 at 77.47°N 23.47°E, in
Svalbard waters inside a nature reserve, with only `name` and `telecom=data_center`. It has no
building, operator, address, website or independent source. The same audit found 184 such bare
points, including internet cafés, computer shops, school labs and offices, and 17 more elements
tagged as a shop, internet café, library, parking, mast, tower, school, house or shed. Those are
skipped or, for bare points, kept only when another source confirms the same site; 20 reviewed
exceptions are in `data/osm-rejected.json`. 221 sites left the map, and IDs stay in `data/ids.json`
with a removal date.

## 2027-01-02: incomplete records are filled from official pages

QuoVadis Datacentre had no website or operator logo because its listing came only from Data Center
Map. Its official site gives the datacentre page, address and logo. `data/operator-websites.json`
now collects official operator sites from pages already captured for logos, checked homepages,
exact name/country/brand matches in PeeringDB organisations, and a site's homepage reused only
within the same operator and country. The pipeline fills an empty `website` claim on 9,186 sites
from 2,695 entries; existing claims are never replaced. QuoVadis logo is from its own header and
its site now links to its datacentre page.

## 2027-01-02: D / Site is the icon

The old favicon was two thin map lines and a redaction bar, and the lines vanished at 16px. The
icon is now a square D around the building marker, built on a 16px grid with the `ground`,
`signal` and `site` tokens. The favicon fills the tile, while home screen icons leave 10% for
corner masks. The same mark is the kit in `docs/brand/dclassified-logo-kit.zip`; `pnpm assets`
draws the PNG icons with Chromium.

## 2027-01-02: the change log keeps every run

The change log stamped entries with the Overpass snapshot date and kept only the latest 5,000
entries. Runs on one snapshot all looked alike, a large refresh erased the earlier history, and
sites marked removed in the new records were skipped because they stayed in the detail files.
Entries now use the run date, removals are detected when the removed date appears, and every run
is appended without dropping old entries. `/changes` shows 500 entries per page with links through
the full record, while the Atom feed carries the latest 100. The recorded 5,000 entries before the
website fill are restored and the 9,186 website changes are dated 2027-01-02.

## 2027-01-02: the last changed date follows the data

`meta.generated` used the day of the OpenStreetMap snapshot, so About still said "Last changed
2026-12-27" after 9,186 websites changed on 2027-01-02. The generated date is now the run day when
the data differs from the previous files, and otherwise the newest change-log date, so a run with
nothing new keeps it. About, the map masthead, list, statistics, quality, sources, dataset page and
the Dataset JSON-LD all read this date. The files are rewritten when the generated date moves;
later no-change runs still leave them as they are.

## 2027-01-02: operator logos come from the operator's own site

Layer3 had no logo and Galaxy Backbone had only a directory mark. Both now use the mark in their
own header; `operator-logos.mjs` also recognises header and navbar classes around an inline SVG.
Three provider entries with singular spellings and the corrected Centre de Calcul name are linked
by alias. Published operator logos rise from 5,472 to 5,477; 1,112 operators have no verified mark,
most with no public website.

## 2027-01-02: one record for Galaxy Backbone's Abuja site, and its capacity

Three directories listed the National Shared Services Centre under names too different to match, so
its facts were spread over IDs 9386, 15316 and 28568. Galaxy Backbone's FAQ names one data center in
Abuja, so a curated entry now links the listings in `same`, and 9386 stays.

Capacity is 0.825 MW, the figure the operator published with 128 racks; its old page is offline, so
the source is the directory page that quotes it. The operator's new page says "10 MW+" for Abuja.
That is not used: it is open-ended, twelve times the earlier figure without an announced expansion,
and the same page counts three sites where the FAQ counts two. The 2 MW in one listing is what the
site can grow to. No source gives a PUE for this site, QuoVadis Bermuda or Layer3, and none gives a
capacity for the last two, so those fields stay empty.

## 2027-01-02: capacity, PUE and more from registers, filings and listing text

Capacity was empty on 20,157 of 25,341 sites and PUE on 24,283. Four kinds of source now fill part
of that. Two authorities publish per data center under the Energy Efficiency Directive: the German
data center register (134 entries used) and the Netherlands Enterprise Agency (46). Both name the
operator or the postcode, so each row was matched by hand. Operators' site lists, factsheets and
filings give most of the other 460 entries in `data/site-facts.json`. 3,983 operator pages were read
for the same fields. 2,158 facts were already in the running text of directory listings; they sit in
`data/directory-facts.json` with the exact quote, and drop out when the listing no longer has it.
AWS publishes PUE per region and Google per campus, and both stand in their curated entries.

Every passage was fetched again and found in its source, then checked a second time against the
record. Left out: campus totals and campus PUE on one building, "up to" and "10 MW+" figures of
running sites, PUE targets, limits, fleet averages and the PUE of a site that is not running,
generator and UPS sizes, and power leased by one of several customers. Microsoft gives PUE per
continent only. Vantage's site and the California Energy Commission refused our reader, so nothing
was taken from them.

| Field | Empty before | Empty after |
|---|---|---|
| Capacity | 20,157 | 19,530 |
| PUE | 24,283 | 23,997 |
| Tier | 22,379 | 21,705 |
| Year built | 15,970 | 15,586 |
| Technical space | 23,706 | 22,717 |

Most operators publish none of these per site, so most of the remaining fields stay empty.

## 2027-01-02: installed power and campus expansion

Aruba's [2025 disclosure](https://www.aruba.it/documents/certifications/it/dati-di-efficienza-energetica.aspx)
gives installed IT power and data hall area by building. At Ponte San Pietro the three buildings
share a campus code, so their explicit matches take precedence over a name match. In Rome only
DC-A appears in the disclosure. [Aruba's filing](https://va.mite.gov.it/File/Documento/1278525)
describes DC-B as under construction.

[Telehouse South](https://www.telehouse.net/wp-content/uploads/2025/08/Telehouse-South-Fact-Sheet-2025.pdf)
reports 7.4 MW in service and 18 MW at full build-out. [Nscale Glomfjord](https://www.nscale.com/ai-infrastructure/glomfjord)
reports 30 MW in service and 60 MW after expansion. The map uses the operating figure in both cases.
For Austrian sites reporting annual energy totals, PUE is total energy divided by IT energy for the
same year, rounded to two decimals.

## 2027-01-02: operator fact sheets and annual reports

A second pass read operator fact sheets, regional pages and filings that the first pass had not
reached: TierPoint, TenPeaks, DCI and Telkom filings, DigitalOcean's launch notes, FirstLight,
Hivelocity, HIVE, KINX, KT Cloud, TM One, neuCentrIX, Lintasarta, Converge, CRA, Neterra, IIJ,
Sakura and IDC Frontier. 56 facts were added on 51 sites: 8 capacity, 22 tier, 16 year built and
9 technical space. No new PUE was found per site. One value was corrected: DCI Adelaide 01 lists
1,750 m² of technical space on the operator's page, not the 6,000 m² building footprint.

## 2027-01-02: Sify, African operators and remaining site lists

A third pass covered operators and registers the earlier rounds had not reached. 25 fields were
filled on 19 sites: 9 technical space, 6 year built, 5 capacity and 5 tier. No PUE is published
per site by these operators. The sources were Sify's 2025-26 annual report (Rabale T4 built
capacity 8.10 MW), Teraco's Isando campus list (32,000 m² white space), iColo/Digital Realty's
site pages, NBO2 press release and property factsheet (6.4 MW, 3,600 m² whitespace, 2026,
designed to Uptime Institute Tier III), Wingu's Ethiopia pages, Africa Data Centres' Accra and
Kigali announcements, Raxio's country pages, AirTrunk's location pages (data hall areas) and
ODATA's location pages (designed to Tier III standard).

Kept out: Mapletree's lettable and gross floor areas (not technical space), PDG campus totals
where the record is one building or an aggregate of several sites, Keppel's gross floor areas,
QTS and CoreSite pages without a per-building power figure, GDS and VNET aggregate capacities,
and Equinix fleet PUE. No new source yielded a running-site PUE for a single building.

## 2027-01-02: Equinix colocation space

Equinix IBX pages list "Colocation Space" in m² and ft² in their building facilities table.
The sitemap URL was matched to the site's facility code from its name, and the page title had to
match that code and the site's direct website URL was used where present. 43 sites gained a
technical space figure (one source per site). Pages without the table (xScale and regional
pages), zero values (MA5), a page mapped to two unmapped records (FR7) and a title code that
differed from the record (SY5b) were left out. The pages give no per-building power capacity or
PUE. Switch's MVA tables, Sabey's campus mission-critical square footage and PDG campus totals
were also left out where the records are single buildings or the figures are "up to" or campus
aggregates.

## 2027-01-02: STACK building rows and Digital Realty building size

STACK location pages list each building with its critical capacity in MW and floor area in sq ft.
33 buildings gained a technical space figure from those rows. The same pages disagreed with
directory claims for four capacities (CHI01A 15 MW, NAL01A 11 MW, NAL01B 51 MW, POR01B 72 MW) and
for OSL03B's technical space (34,745 ft² instead of 900 m²); those directory claims were replaced
by the operator's page.

Digital Realty data center pages list "Total building size" in ft² and m². The dataset already
uses that figure for technical space where it had one (for example ZUR1), so ten more sites were
filled from the pages matched through the sitemap. NBO2's page conflicts with its 2026 property
factsheet and was skipped; HND10+HND11 and STO1-6 were skipped because the page describes one
part of a combined record. GDS's per-data-center area table appears only in its 2023 report and
was left out as stale; H5 and Sabey campus totals were not split across buildings.

## 2027-01-02: CyrusOne, DataBank and EdgeConneX floor areas

CyrusOne pages state "Technical IT Space" in sq ft or sq m and "Total IT Capacity" in MW per
facility. Six records gained a technical space figure, including the combined NVA1/NVA2/NVA3
record whose name matches its page. NVA5 gained its 116 MW total capacity; HOU3 uses the page's
building-specific 174,000 sq ft line, not the campus total. Pages for multi-building campuses
(PHX, CHI, DFW, SAT, NVA9-NVA10 and others) were not copied onto single buildings.
CIN3's URL serves CIN2's page, so it was skipped.

DataBank pages state "IT Square Footage" and "Critical IT Load". Five sites gained their floor
area. Plano DFW3's directory capacity of 13.5 MW was replaced by the operator's 12 MW critical
IT load. EdgeConneX Munich MUC01 gained its 2,787 m² space figure. Vantage replied with a
challenge page; QTS, CoreSite, T5, Flexential, H5 and Sabey had no usable per-building table.

## 2027-01-02: NTT facility pages and DataBank rows

NTT Global Data Centers location pages list critical IT load and server-room space per facility.
The sitemap exposed 75 facility pages; 42 sites were filled or updated: 32 NTT records (including
duplicate directory records for the same facility), nine DataBank records and CyrusOne NVA9.
DataBank pages supplied floor areas for DFW9, DFW10, DFW11, DFW12, HOU1, ATL5, ATL6, DFW8 and
IAD6. Directory capacity claims were replaced by the operator's figures where they disagreed:
DataBank DFW8 (40.5 to 40 MW), NTT Serangoon (12 to 8.6 MW, both records), Bangkok 2 (4.5 to
5 MW), Jakarta 3 (15.2 to 45.6 MW), Mumbai 5 (28 to 12.5 MW) and Mumbai 6 (21 to 19.2 MW).
Osaka OSK12's 18 MW and 5,000 m² are the first building's figures, not the 36 MW campus.

Vantage passed Cloudflare when opened in the Mac browser, but its individual location URLs now
redirect to the global locations page, which lists markets only. QTS facility pages have no
capacity or floor area; Sabey, H5 and CoreSite pages give campus totals rather than building
rows. Frankfurt 1/2/3/4, Amsterdam 1 and other pages with "plus" or "once fully built out"
areas were left out, as were shared campus pages for multi-building NTT records.

## 2027-01-02: NTT fact sheets and datasheets

NTT facility pages link PDF fact sheets on dam.nttdata.com and images.datacenter.hello.global.ntt.
Their certifications and links were read for 46 newly linked PDFs. 71 NTT sites gained a
datasheet link, 45 sites gained operator certifications, two sites gained Tier III (Tokyo TKY11
and Osaka OSK12) and one gained a year built (Jakarta 3, 2022). Serangoon's existing Tier III
and 2012 values and Jakarta 3's 2022 value were confirmed. The value was applied to every active
record for the same NTT facility, including duplicate directory records. `SiteFactsSchema` now
also accepts optional `certifications` and `datasheet`; the pipeline already supported both
fields in `attachFields`, and `docs/data.md` documents them.

The fact sheets do not publish running-site PUE; Cyberjaya's "as low as 1.6" is a target and was
left out. They also disagree with the newer operator pages on floor area or power at Ashburn VA11
(307,267 vs 300,000 sq ft), Sacramento CA3 (68,469 vs 64,723 sq ft), Mumbai 5/6 (300,000 sq ft and
28/21 MW vs 6,700/8,400 m² and 12.5/19.2 MW), Bengaluru 3 (250,000 sq ft vs 5,800 m²) and Ho Chi
Minh City 1 (5,000 vs 3,100 m²); the page values were kept. Frankfurt 4 and the city brochures
without per-building specifications were used only as datasheet links. Wrong links were skipped:
Chennai 1/2, Noida and Mumbai BSE point to a market article, Bangkok 2 points to Bangkok 3's PDF,
Cyberjaya 5 points to Cyberjaya 4's PDF, Ashburn VA7 is 404, TX4 and Jakarta 2A have no active
record, and the Frankfurt 5 flyer is not a fact sheet.

The offline archive now has 956 datasheet entries and 797 PDFs in R2 under `datasheets/`; the 46
new NTT PDFs were downloaded to `pipeline/.cache/datasheets/` and uploaded to R2. All active
datasheet URLs are covered by `data/datasheets.json`.

## 2027-01-02: STACK, atNorth, Equinix, Digital Realty and EdgeConneX rows

STACK location pages list a row per building with floor area and MW. Eight building records
gained technical space. STACK ATL01A replaced its Baxtel area of 54,000 sq ft with the
operator's 105,000 sq ft; ATL01B, SVY02A, SVY01C, SVY01D, TOR01A, TOR01B and TOR01C gained
133,000, 466,000, 357,000, 300,000, 89,000, 217,000 and 212,000 sq ft. Row capacities matched
the directory capacities already on those records. Campus rows and rows naming no active
building were skipped. atNorth site pages supplied DEN01's 27,728 m² campus size, SWE01's
6,400 m² facility size, ICE03's 50 MW campus capacity and DEN02's duplicate record 500 MW.
Hectare figures on those pages are land area and were skipped, as were PUE targets of ≤1.2.

Equinix facility pages supplied colocation space for MN1 (1,363 m²), MN3 (150 m²), FR7
(6,889 m², both records) and LD9 (15,372 m²). Pages that say "This data can't be displayed right
now" were skipped, as were MA5's zero space and FR2's campus total for the fractional FR2.6
record. Digital Realty facility pages list compliance certifications per site. Those lists were
added to 16 records: eight had no certification field and eight had directory-only claims from
DataCenterMap or DataCentreInfo, which the operator page replaces. Digital Realty pages publish
total building size rather than technical space and no capacity, so no floor area or MW changed.

EdgeConneX's 61 location pages yielded CBD Kuala Lumpur (6 MW current power, 19,200 m² space)
and Tianjin TJ1 (two 1,000 m² Phase 1 data halls, 2,000 m²). Buenos Aires already carried the
operator's 3.5 MW and 23,043 sq ft, and Jakarta's existing 6 MW operator data sheet was kept
over the older page's 2 MW operational figure. Planned values such as "up to" and campus totals
covering several buildings were skipped. CloudHQ's QRO Campus page gives 660 MW total critical
IT load for the planned Querétaro campus. Other CloudHQ capacity holes belong to individual
buildings inside multi-building LHR, LC and MCC campuses and were left empty.

The batch changed 36 active sites without adding or removing any: capacity filled for 4 sites,
technical space for 16 (including one operator replacement of a directory area), and
certifications filled for 8 sites with 8 more directory certification claims replaced by
Digital Realty's own compliance lists.

## 2027-01-02: Colt DCS, Csquare, Telehouse, Skybox and AirTrunk rows

Colt DCS location pages give IT power and gross/white space per site. Thirteen records gained
technical space or capacity: Inzai 1 (4,000 m², both directory records), Inzai 2 (5,000 m²),
Inzai 4 (8,747 m²), Inzai 5 (30,159 m²), Shiohama (5.6 MW and 21,348 m²), Frankfurt City
(1.2 MW and 2,620 m²), Frankfurt Three (17,500 m²), London 5 (5,000 m²), London West/Powergate
(9,553 m²), Les Ulis PAR1 (9,384 m²), Rotterdam (11,400 m², replacing a 10,000 m² directory
value) and Chennai 1 (96 MW). Shiohama and Frankfurt City corrected directory capacities of
15 MW and 2.4 MW to the operator's 5.6 MW and 1.2 MW. Combined pages with no per-building split
were skipped: Berlin 1 and 2 (54 MW), Frankfurt 4 and 5 (63 MW), Mumbai 1 and 2 (22 MW), London
6-8 (98 MW), Paris 5 and 6 (55 MW) and Yoshikawa (80 MW). London 4 was skipped because the page
describes a 31 MW development under construction while the record is operating; Rotterdam's
"potential maximum" 15 MW was kept only as its existing capacity, not added again.

Csquare market pages have one specification block per data center with raised-floor or usable
area. Twenty single-record sites gained technical space. Eight replaced directory claims:
EWR5 (98,600 to 59,572 sq ft), LAX5 (70,580 to 52,470), BOS4 (62,257 to 38,977 usable sq ft),
SEA3 (50,400 to 21,371), PHX3 (73,500 to 50,256), ATL1 (67,675 to 102,421), DFW2 (77,124 to
43,366) and DFW3 (77,124 to 61,348). Other values filled empty fields: LAX3, LAX4, IAD3, IAD4,
DEN2, SEA2, CMH1, PHX1, YYZ1 (2,368 m²), YYZ2 (3,450 m²), ABQ1 and DFW1. Pages shared by several
records were skipped (EWR2, EWR3, SFO1, SFO2, SFO3, SFO4, DEN1, BOS1, MSP1, SEA1 and the
multi-pod IAD1/IAD2 blocks). Utility power was not treated as IT capacity.

Telehouse pages gave Beijing BDA's 25,000 m² colocation space and Magny 2's 12,000 m² IT space.
Skybox pages supplied facility areas for Nova/Northern Virginia (210,500 sq ft, both duplicate
records), Austin I (141,000 sq ft) and the PowerCampus Dallas campus record (1,000,000 sq ft).
AirTrunk's JHB3 and JHB4 pages each give 11,150 m² of technical data hall area; their "+MW"
capacity values are lower bounds and were skipped. The batch changed 41 active sites: technical
space filled for 31 sites (9 directory values replaced) and capacity filled for 1 site (2 more
directory capacity claims corrected).
