[![DCLASSIFIED. The cloud has an address. A 3D map of Ashburn, Virginia: roads as glowing cyan lines, data centers as orange markers, one building locked in lime.](docs/banner.webp)](https://dclassified.hiiruki.moe)

# DCLASSIFIED

A full-screen 3D map of the world's data centers, built only on public data. It starts at the globe, drops into a city drawn as glowing road lines, and marks each data center with how precisely its location is known.

## Status

Live at **[dclassified.hiiruki.moe](https://dclassified.hiiruki.moe)**. [`CHANGELOG.md`](CHANGELOG.md) lists what each version added.

What works: the map from the globe to the building, site markers with precision, locking onto a site with an orbit and its record, search with operator logos and coordinates, filters and quick presets for capacity, PUE, year built, tier and security, a list view that needs no WebGL with visible-bounds filtering and CSV/GeoJSON export, links that open the same view, a page for every site, operator and country that needs no JavaScript, a country index and overview pages, a year-built timeline, change and data-quality dashboards, nearby-site relation lines, year-built playback on the map, a map display panel with a site-density heatmap, a coverage grid and cluster weights, nearby sites from my location or coordinates, a straight-line measuring tool, a compare page, adaptive drawing quality with a manual performance mode, and the data pipeline with a weekly refresh. The 1.0.0 accessibility audit and adaptive quality work are included.

## How precision works

Public sources do not know every location equally well. Each site carries one of four levels, and the map draws them differently:

| Precision | Meaning | Marker |
|---|---|---|
| `building` | The source maps the building itself | Solid square |
| `address` | The site is mapped, but not as one building outline | Solid circle |
| `city` | Only the city is published | Hollow dashed circle |
| `country` | Only the country is published | Larger hollow dashed circle |

A `city` or `country` marker sits at the center of an area. It does not mean that a data center stands at that point.

Cloud regions are kept apart from data centers. Operators publish a region's city, but usually not its buildings, so a region is never shown as one building.

Unknown facts stay unknown. Nothing is filled in with a guess.

## Find a site

- **Search** with `/` or `Ctrl/Cmd+K`: sites, operators, cities, countries, addresses and coordinates such as `52.52, 13.405` or `52.52N 13.405E`. Typing errors are fine. Coordinates move the camera there and open the nearest-sites panel.
- **Filter** by operator, country, status, precision, capacity, PUE, year built, tier and security in the key of the map. Quick presets cover exact buildings, operating with capacity, under construction, PUE unknown and year unknown. `built` means built in or before that year.
- **Timeline** above the readout: drag the year slider or press play to watch the map grow year by year. Sites without a published year are counted separately and never silently included.
- **Clusters**: click a cluster to zoom in to its expansion zoom and center, as in the first release.
- **Relations**: lock an exact site to see dashed lines to nearby exact sites within 500 m, with distance labels; click a line or endpoint to switch. City and country markers get no lines.
- **My location** in the map controls is off by default. A click asks the browser for location permission, marks one point and moves the camera there; clicking again hides it. No location is requested on load, no watcher starts, and the point is not kept between visits. While shown, **Sites near you** lists the nearest published points with straight-line distance and precision.
- **Compare**: open **Compare** from a site page or a map/list record, or go to `/compare?sites=<slug>,<slug>` (slugs or IDs, up to four). The table shows each published fact, missing values stay empty, and straight-line pair distances sit below it.
- **Measure distance** in the map controls: click two points or two sites to draw a dashed straight line with distance and bearing. The pair is saved in the URL as `measure=`; click the control again to clear it.
- **Map display** in the map controls: a 2D flat map, cluster labels by site count or known capacity, a site-density heatmap, published-capacity circles with a coverage count, and a coverage grid for known capacity, PUE or year built. Sites without a value are not drawn as zero.
- **2D flat map** in **Map display**: the whole world as one flat sheet instead of a globe, repeating sideways, north up, without tilt, rotation or orbit. Up close, buildings become footprints; labels, markers, lock, measure and filters still work. `flat=1` carries the mode in the address; turning it off brings back the globe and its automatic 3D pitch.
- **Visible sites in list** in the map controls: opens `/list` with the current map bounds in `bbox=west,south,east,north` beside the active filter. The list shows the count in view, exports only those rows, and offers **Clear bounds**.
- **Performance mode** in the map controls: lowers pixel ratio, turns road glow off, hides buildings until closer, and stops automatic orbit. FPS appears in the readout only while it is on. Adaptive quality steps down automatically on sustained slow frames and back up after sustained headroom; software rasterisers are left alone.
- **List** at `/list`: the same sites as a sortable table. Browsers without WebGL2 get it instead of the map.
- **Keyboard on the map**: arrow keys move, `+` and `-` zoom, `Enter` opens the site nearest to the center, `Esc` releases it. The timeline toggle opens the slider and playback button; those, my location, the visible-sites control and performance mode work by keyboard too.

The address holds the view, so a copied link opens the same one:

```
/#map=16/39.0077/-77.4676/30/62&lock=1381&operator=Equinix&country=DE&status=construction,planned&precision=building
```

`map` is zoom, latitude, longitude, heading and pitch. `flat=1` shows a flat map instead of the globe, north up, with tilt, rotation and orbit off; it wins over the heading and pitch in `map` and survives the list round trip. `lock` is the ID of a site. `built` is the latest year built to include; sites without a year are left out of that filter and counted separately in the timeline. On the list, `bbox` limits sites to the visible map bounds; `known` and `missing` name published or missing facts. `near=lat,lon,km` limits sites to a straight-line radius around a point; the map draws a dashed ring and the list can export the result. Every part is optional.

Every site also has a page of its own at `/dc/<slug>`, with every fact, its own source and access date, and the outline of the building. That address never changes, also when the site is renamed or leaves the map. The map record is a compact value-only summary in Site, Place and Published facts boxes; sources, other claims and long detail lists live on the site page, linked as `Site page`.

Each country with active sites has an overview at `/country/<code>`: site and operator counts, precision distribution, coverage of capacity, PUE and year built, and the largest operators and cities. `/countries` lists every country with its coverage; both pages work without JavaScript. Named cities also have a page at `/city/<country>/<city>`: sites sorted by published capacity, precision mix, coverage and top operators, with map and list links.

Every indexed site has its own link preview card at `/og/<slug>.webp`, drawn at build time with its name, operator, place, status, published capacity and precision. Sharing `/dc/<slug>` shows that card, and so does **Copy link** in the record of a site: it copies `/dc/<slug>?map#…`, which opens the same view on the map. Other pages share the map of their country or the world. The site pages also link a lightbox for each photograph, opened with a fragment and closed by its link, so the pages keep shipping no JavaScript.

`/new` lists sites added by the latest dataset refreshes, with an Atom feed of additions and other changes at `/changes.xml`. Both work without JavaScript and every page advertises the feed. `/dataset` lists the published JSON files, schema, license and refresh date.

Campus pages group active sites that share one exact normalized address within 1.5 km or sit within 30 m in one building: `/campus/<slug>` lists the sites, operators and published capacity total. Slugs use the lowest permanent site ID in the group; the grouping is not an operator's campus claim.

`/stats` is a static dataset summary without JavaScript: key totals, field coverage, location precision and status, leading countries and operators, published capacity totals and distribution, capacity by status, the largest published capacities with their status, opening years and PUE. Missing values are counted separately and never treated as zero.

`/sources` is a static provenance summary without JavaScript: claims by source family and field, sites with multiple claims, the most cited domains and latest access dates. Each claim keeps its source URL and access date; disagreements keep every claim.

`/compare` compares two to four sites side by side, with a search picker for adding sites. It loads the published dataset in the browser and needs JavaScript.

Site pages have a print stylesheet: the layout becomes one column, actions and the lightbox are hidden, every section prints, facts keep their source addresses, and rows avoid breaking across pages. Printing to PDF from the browser gives the full record.

## Run it locally

You need Node 22.17 or newer, pnpm 12 and a browser with WebGL2.

```bash
pnpm install
pnpm dev
```

`pnpm build` draws the link previews and `pnpm assets` draws the PNG icons with Chromium. Install it once with `pnpm exec playwright install chromium`.

The dataset is in the repository, so the site runs without fetching it. Cleaned operator logos live in `data/logos/` (monochrome masks in `data/logos/operators/`, original colours in `data/logos/color/`). For local preview with photographs and logos, copy the photos and logos into `static/` with `pnpm assets:local` (git keeps local copies under `static/logos` and `static/photos` out of the tree). Detailed map tiles come from OpenFreeMap over the network. To use another provider with the OpenMapTiles schema, set `TILES_URL` as shown in `.env.example`, and update the attribution on the map to match.

Production build:

```bash
pnpm build
pnpm preview
```

The result in `build/` is static files. `docs/deploy.md` covers hosting.

Rebuild the dataset from its sources:

```bash
pnpm data
```

This queries public services, so run it only when you need fresh data. `pnpm data:offline` uses the local cache from an earlier run.

## Project layout

```
src/lib/map/      map lifecycle, style, markers, camera, lock and orbit
src/lib/record/   the record of a selected site
src/lib/hud/      panels on top of the map: search, filters, readout and log
src/lib/list/     the list view
src/lib/facility/ the pages of the sites: text, outline, structured data, corrections
src/lib/read/     the frame of the pages to read: sites and about
src/lib/seo/      title, description and link preview of every page
src/lib/state/    address, filter, session log, preferences
src/lib/data/     shared schema, data loaders, search
src/routes/       pages
pipeline/         build-time data scripts
data/             curated facts, directory snapshots, permanent ID map
static/data/      generated dataset
static/map/       generated map glyphs and coastline
workers/          Cloudflare Worker that serves the site pages from R2
docs/             data notes, deployment, decisions
```

Built with SvelteKit, MapLibre GL JS, MiniSearch, Valibot and TypeScript.

## Data sources

| Source | Used for | Terms |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | Positions, building outlines, names, operators | ODbL 1.0, © OpenStreetMap contributors |
| [Wikidata](https://www.wikidata.org/) | Operator identity, official websites, city and country center points | CC0 |
| Operators' own pages | Cloud regions and sites they publish, in `data/curated/` | Facts, each with its source URL and access date |
| [PeeringDB](https://www.peeringdb.com/) | Interconnection facilities, in `data/directories/peeringdb.json`; logos of organisations, in `data/logos-official.json` | Public data, each entry links to peeringdb.com |
| [Data Center Map](https://www.datacentermap.com/datacenters/) | Commercial sites, in `data/directories/datacentermap.json`; company logos, in `data/logos-official.json` | Public listings, each entry links to datacentermap.com |
| [Baxtel](https://baxtel.com/) | Commercial sites in `data/directories/baxtel.json`, company logos in `data/logos-baxtel.json` | Public listings and company pages, each entry links to baxtel.com |
| [Data Centre Info](https://datacentreinfo.com/datacentres/) | Sites with capacity, technical space, tier, certifications and technical details, in `data/directories/datacentreinfo.json` | Public listings, each entry links to its page |
| [Datacenters.com](https://www.datacenters.com/providers) | Operator logos, in `data/logos.json` and `data/logos/` | Public provider listing, each logo links to its provider page |
| [Natural Earth](https://www.naturalearthdata.com/) | Coastlines, country lookup | Public domain |

Map tiles are by [OpenFreeMap](https://openfreemap.org), in the [© OpenMapTiles](https://openmaptiles.org/) schema, with data from OpenStreetMap.

Precision rules, merging rules and known gaps are in `docs/data.md`. The current totals are in `static/data/meta.json`.

## Licenses

Code and data have different licenses.

- **Code: MIT**, in `LICENSE`. Use it, change it and sell it, as long as you keep the copyright notice.
- **Dataset: Open Database License (ODbL) 1.0**, in `LICENSE-DATA`. It contains OpenStreetMap data, so the same license applies. You may use and share it if you credit OpenStreetMap contributors. If you publicly use a database derived from it, you must offer that database under the ODbL too.

`LICENSE-DATA` lists the files it covers. The fonts Sometype Mono and B612 are under the SIL Open Font License 1.1.

## Contributing

- **Wrong or missing site?** Fix it in [OpenStreetMap](https://www.openstreetmap.org/) if it is mapped there. The weekly refresh picks it up. For everything else there is a correction form, linked from every record.
- **A record that should go?** Use the same form. `docs/data.md` says how a record is withheld and what stays.
- **Facts an operator publishes** go in `data/curated/`, with the operator's own page as the source and the date you read it.
- **Not accepted:** private or leaked information.
- **Security details** from public sources are allowed and kept, because this project is also used by law enforcement.
- **Code:** branch from `main`, use [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), and run `pnpm check`, `pnpm lint`, `pnpm test` and `pnpm build` before opening a pull request.

`AGENTS.md` has the architecture rules, `DESIGN.md` the design system. The logo kit, with SVG, PNG, PDF, ICO and the usage guide, is in [`docs/brand/dclassified-logo-kit.zip`](docs/brand/dclassified-logo-kit.zip).
