---
name: DCLASSIFIED
description: The cloud has an address.
colors:
  ground: "#0b1114"
  panel: "#141c20"
  text: "#dce8e8"
  muted: "#8fa6a8"
  line: "#5f7678"
  signal: "#6fe3e6"
  road-minor: "#3e8c93"
  mass: "#2f6f78"
  lock: "#b4f85a"
  site: "#ff9a4d"
  notice: "#ffd91f"
  fault: "#ff6b5e"
  water: "#070c0f"
typography:
  hud:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "13px"
    fontWeight: 500
  wordmark:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "22px"
    fontWeight: 700
    letterSpacing: "0.08em"
  wordmark-phone:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "18px"
    fontWeight: 700
    letterSpacing: "0.08em"
  target:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "16px"
    fontWeight: 700
    letterSpacing: "0.04em"
  hud-strong:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "13px"
    fontWeight: 700
  label:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "12px"
    fontWeight: 500
    letterSpacing: "0.06em"
  body:
    fontFamily: "B612, B612 DejaVu Fallback, B612 Fallback, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.65
  title:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "32px"
    fontWeight: 700
  title-phone:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "24px"
    fontWeight: 700
  section:
    fontFamily: "Sometype Mono, Sometype Mono Fallback, monospace"
    fontSize: "18px"
    fontWeight: 700
rounded:
  none: "0px"
---

# Design System: DCLASSIFIED

<!-- seed: none (pinned) -->

## Overview

**Creative North Star: "The Map Instrument"**

Seed: `none (pinned)`. The owner set the visual direction in full; no direction was rolled or generated.

The map fills the screen: dark ground, luminous roads, orange sites. Panels are small, square and quiet, and exist to help read it. Design for a visitor alone with a bright screen at night, following a road toward a building.

Surfaces and their modes:

- **Map (`/`)**: Operate. The visitor is doing something; panels stay dense, familiar and out of the way.
- **List (`/list`)**: Operate. The same sites as a table on the plain ground, for reading, comparing and for browsers that cannot draw the map.
- **Site pages (`/dc/<slug>`) and about page (`/about`)**: Read. Paragraphs, a real measure, comprehension first. No JavaScript, so nothing here may depend on it.

The authored moment is **declassification**. When a record opens, solid bars over its values wipe away left to right and reveal each public fact. It takes 700 ms at most and never blocks reading. The text is in the DOM from the start. A field without public data says `NO PUBLIC RECORD` and never gets a bar, because a bar would imply that something is hidden. With reduced motion, values simply appear.

**Key Characteristics:**

- Near-black ground with a blue-green tint, never pure black
- Cyan world, orange data centers
- Square corners, one-pixel borders, no shadows
- Glow only inside the map
- Real numbers only

### Exceptions to Impeccable defaults

Three, and only these. Each is a decision by the owner, because the subject is a map instrument that shows coordinates and records.

| Exception | Where | Why |
|---|---|---|
| Near-black theme | Every surface | Thin road lines and site markers need a dark ground to carry the map. |
| Glowing lines | Map canvas only | Glow encodes road rank and marks the network. In CSS it would be decoration. |
| Monospace type | HUD, map labels, records, wordmark | Coordinates, counts and codes align, and the slashed zero stays distinct from O. |

Every other Impeccable rule stays enforced, including no small label above a heading and no one-sided accent bar. No detector waiver is configured: in Impeccable 4.13.21 none of the three produces a finding when used as described here. A CSS glow does raise `dark-glow`, and that finding is correct.

## Colors

One cool family for the world, one warm color for its subject. Values live in `src/lib/styles/tokens.css` and nowhere else; CSS and the map style both read that file. Contrast is measured against `--ground` / `--panel`.

### Primary

- **`--signal`** (12.5 / 11.4): major roads, links, focus ring.
- **`--site`** (9.0 / 8.2): data center markers.

### Secondary

- **`--road-minor`** (4.9 / 4.4): secondary roads.
- **`--mass`** (3.3 / 3.0): building volumes.
- **`--water`**: map only. Sea and lakes, one step below the ground.

### Tertiary

- **`--lock`** (14.9 / 13.6): the one selected target: its reticle, its building and the banner of its record.
- **`--notice`** (13.8 / 12.5): under construction, planned, warnings.
- **`--fault`** (6.8 / 6.2): errors only.

### Neutral

- **`--ground`**: page and map background, and text on `--site` or `--lock`.
- **`--panel`**: panels, 88 to 94% opaque over the map.
- **`--text`** (15.2 / 13.8): primary text.
- **`--muted`** (7.4 / 6.7): secondary text and units.
- **`--line`** (3.9 / 3.6): borders and icons. Too weak for body text.

### Named Rules

**The Color Has a Job Rule.** Cyan draws the world, orange marks data centers, lime marks the single selected target. Two lime things on one screen is a bug.

**The Second Signal Rule.** Color never carries meaning alone. Pair it with a shape or a word.

## Typography

**HUD and map font:** Sometype Mono, 500 and 700.
**Reading font:** B612, 400 and 700. Reserved for paragraphs on the Read surfaces; the map and the list do not use it.

Both are open-licensed and self-hosted. Only the HUD face is preloaded.

### Hierarchy

- **Wordmark** (700, 22px, 18px on phones, 0.08em): the page's one heading above HUD size.
- **Target** (700, 16px, 0.04em, uppercase): only the banner of the selected site.
- **HUD** (500, 13px): default for values and sentences, in normal case.
- **HUD strong** (700, 13px): emphasis inside the HUD.
- **Label** (500, 12px, 0.04 to 0.08em): short labels, uppercase.
- **Title** (700, 32px, 24px on phones): the heading of a Read surface.
- **Section** (700, 18px): headings below it.
- **Body** (B612 400, 16px, line height 1.65): paragraphs on Read surfaces, at most 36rem wide, which is 65 to 70 characters.

Map labels use the same family through generated glyphs, in the fontstacks `Sometype Mono Medium` and `Sometype Mono Bold`. Place names are uppercase and widely tracked; site names stay in normal case. Place names use a Latin form where the tiles have one.

### Named Rules

**The Twelve Pixel Rule.** No text is set smaller than 12px, on the map or in the HUD. The tilted map shrinks what is far away: site names disappear before they get too small, place names and marker counts shrink with the distance.

**The Labels Only Rule.** Uppercase and tracking belong to labels. Values and sentences stay in normal case.

## Layout

The map is full screen at every size and panels cover as little of it as they can. Instruments sit at the corners and the center stays clear.

- **From 40em wide:** masthead top left with search and the status line under it, filter bottom left, map controls and attribution bottom right, 16px from the edges. The display menu and map buttons share the bottom-right corner; when a record is open, the record panel stacks above them instead of sitting beside them.
- **Readout:** one line of camera values between filter and attribution from 90em wide, above the attribution below that. Under 64em it is a button that opens values and log together.
- **Filter:** starts open only from 64em wide and 50em high. Elsewhere it is one line with the number of sites. Advanced facts and the legend sit in closed disclosures; an active facts filter opens its disclosure.
- **A selected site:** its record stands on the right from 60em wide, or from 48em on screens up to 40em high. Otherwise it is a sheet of at most 60% of the height that starts as the banner and one line. The target is centered in what the panels leave free.
- **Timeline:** a compact `Built by` toggle, closed by default, at the top center from 60em wide and above the readout on narrower screens. Opening it reveals the play button, year slider and dated summary; on phones it is one row. It is hidden on very short screens and while a record is open on narrow screens; the `Built by` filter in the key remains available there. The toggle always shows the active year or `Any year`.
- **Below 40em:** masthead and search are bars flush with the top edge, the attribution one flush with the bottom edge. The masthead keeps only the site total beside the wordmark. The closed filter and the closed readout share one row above it; an open one covers the controls. Search fills the screen. While a site is selected, its sheet takes the place of search, filter and readout. The map buttons use two columns, with the display menu above them.
- **Notices:** on very short screens a notice floats over the map instead of pushing the controls and attribution out of the viewport.

Touch targets are at least 44px. Content works at 320px width and 200% zoom. Attribution is visible at every size.

## Elevation & Depth

No shadows. A panel separates from the map by its opaque `--panel` surface and a one-pixel `--line` border.

**The Network Glows Rule.** Glow exists only inside the map canvas, on roads and the locked building. It always means "this is the network". A road's glow is a wide, blurred, low-opacity line under a crisp thin one, not a bloom pass.

## Shapes

Square corners (`0px`) and one-pixel borders everywhere in the HUD.

Marker shape states precision. A filled marker is a known place; a hollow one is an area:

| Precision | Marker |
|---|---|
| `building` | Solid square with a thin ring |
| `address` | Solid circle with a thin ring |
| `city` | Hollow dashed circle |
| `country` | Larger hollow dashed circle |

Operating sites use `--site` and are filled. Construction and planned sites use `--notice`: construction is half filled, planned is an empty outline.

**The Hollow Rule.** Filled means the place is known, hollow and dashed means only its area is. Markers, the ring around a selected site and the banner of its record all follow it: `LOCKED:` in solid lime, `MARKED:` in a dashed lime outline.

A locked site has four corner brackets, a ring, and a dashed circle on the ground whose dot is the camera's heading. Its building is a lime volume with the same two-layer glow as the roads. A marked site has only a dashed ring.

A numbered orange disc is a cluster of sites, at world zooms only. A number inside a dashed circle counts sites published at the same city or country point; inside a filled marker with a ring, sites at one address or in one building.

## Instruments

**The key is the filter.** The rows that explain shape and fill are checkboxes with the number of sites each leads to. Nothing checked means any. When a filter is on, the label turns into a filled `FILTERED` in `--signal` and the count reads "182 of 6,014 sites". Quick-filter buttons apply the common presets: exact buildings, operating with published capacity, under construction, PUE unknown and year unknown. Published and missing facts live in the address as `known=` and `missing=`.

**Search** looks like a field and opens a dialog in its own place. Every row says what it is and, for an operator, a place or a country, how many sites it stands for. Picking it shows exactly those. A coordinate pair such as `52.52, 13.405` or `52.52N 13.405E` is also a result: it moves the camera there, clears the filter and opens the same nearby-sites panel with a coordinate heading.

**Readout.** Labels in `--muted`, values in `--text`, in fixed widths so nothing jumps. Decimals follow the zoom, about one pixel and never finer than a meter. FPS appears only in performance mode.

**Timeline.** A compact toggle opens the timeline, closed by default. The range slider controls `built` (in or before the year), with a play/pause button that advances one year every 600 ms. The open summary always names the dated count and the separate `no year` count; the closed toggle still shows `Any year` or the active year. Sites without a year are not hidden; they are counted apart.

**Relations.** A locked exact site draws dashed `--site` lines and endpoint dots to up to eight exact neighbours within 500 m. Each line carries a precision label: `same point`, `within 30 m`, or `nearby · N m`. City and country markers get none. Lines sit above the world and below the site markers, and choosing a line or endpoint switches the lock.

**My location.** A control beside the map buttons is off by default and never asks for location before a click. While the browser is answering, the button is busy. On success a white dot in a cyan ring, labelled `You`, marks the position and the camera goes there at zoom 15 or closer; a second click hides the dot without asking again. A denial or failure leaves it off and shows a notice with the next step. No watcher runs and no position is saved.

**Performance mode.** A map control toggles manual performance mode: lower pixel ratio, road glow off, buildings from closer, no automatic orbit. An FPS row joins the readout only while it is on. Automatic quality steps down after one second above 20 ms frames in order: pixel ratio, glow, building distance, orbit; it steps back up after five seconds of headroom. Software rasterisers are excluded from automatic stepping.

**Map display.** A disclosure above the map buttons holds cluster-label weight (sites or known capacity), a site-density heatmap, published-capacity circles and the coverage grid (off, known capacity, known PUE, known year built). The heatmap shows the density of the shown sites after filters, with a gradient legend and a note that it is not capacity; it fades out at close zoom. Published-capacity circles use graduated `--signal` strokes for sites with a value, with a size legend and a coverage count; sites without a value are never drawn as zero. The grid colours cells by the share of shown sites with a published value; cells with sites but no value have a separate no-data swatch and wording.

**Visible sites in list.** A map control opens `/list` with the current `#map=` camera and a `bbox=west,south,east,north` hash parameter beside the active filter. The list filters to sites inside the bounds, says how many of the filtered sites are in view, exports only those rows, and offers `Clear bounds`. Bounds may cross the antimeridian when west is greater than east.

**Nearby sites.** After My location succeeds or a coordinate search selects a point, the record panel lists the nearest published points with straight-line distance and precision. My location uses the heading `Sites near you`; coordinates use `Sites near <lat>, <lon>`. City and country markers are marked approximate. Picking a row opens its record; the list is computed locally from the loaded dataset. A `near=lat,lon,km` filter narrows the map and list to a straight-line radius; the map draws a dashed `--notice` ring and the filter panel names the centre and radius.

**Measure distance.** A map control starts a two-point straight-line measure. Clicking map points or sites draws a dashed `--text` line with endpoints and a midpoint label naming the straight-line distance and bearing clockwise from north. The pair is written to `measure=` in the address; starting a new measure clears the old line.

**Clusters.** A cluster click flies to its expansion zoom and center, as in the first release. It opens no panel; zooming in splits the cluster.

**Log.** Time, action, object. Only what happened, 50 lines at most, closed until asked for.

**Table.** Rows on the ground, divided by `--line` at reduced strength, headings as labels with their sort direction. A missing value says "No public record" in `--muted` and sorts last. On narrow screens a row becomes a block and keeps its table roles. View bounds and the cluster `sites=` selection stay above the table as removable notes, and exports use the rows left after both.

## Compare

`/compare` is a Read surface with a search picker and a table of up to four sites. Facts stay in columns with missing values marked `NO PUBLIC RECORD`; no score or ranking is added. Pairwise straight-line distances sit below the table with the published-point caveat.

## Read surfaces

A site page says in one or two sentences what is known and how exactly, then shows every fact with its source and the access date of that source. No bars: declassification belongs to the map. Capacity, PUE, year built, tier and every other claim display their own dated citation rather than only a general source list.

`/countries` is a static Read surface without JavaScript, sorted by site count. It lists every country with its site and operator counts and the percentage coverage of capacity, PUE and year built, and links to each country page.

`/stats` is a static Read surface without JavaScript. It describes the published dataset with real totals and coverage, not scores: key figures for sites, operators, countries and published capacity; coverage bars by field; location precision and status counts with their marker glyphs; leading countries and operators; published capacity totals, site-size distribution, country totals and largest sites; opening-year and PUE distributions. Every bar has a visible count and share, and missing values stay separate from zero.

**Map record.** Beside the map the record is a value-only, scrollable panel in bordered boxes: Site (name, operator with the operator logo inline, status, website), Place, Published facts, and More details (description, certifications, connectivity, technical details, sustainability, conveniences, security and last checked) when the record has them. It shows no source links or other claims; `Site page` opens `/dc/<slug>` for the complete record with every claim and dated source. On wide screens the panel stacks above the bottom-right map tools instead of pushing those tools into the middle of the screen; the panel keeps its own scroll area.

`/sources` is a static Read surface without JavaScript. It counts claims by source family and field, sites with more than one claim, the most cited domains and the latest access date. `/campus/<slug>` is a static Read surface without JavaScript for active sites in one exact address or same building; its slug uses the lowest permanent site ID in the group, and the copy says the grouping is not an operator's campus claim.

**The outline** is what no other map of data centers shows: the mapped building, north up, filling its frame at any size. A scale bar and a grid of the same step carry the size. It takes the color of its marker, not `--lock`, because nothing is selected here. Without an outline there is no such section: the sentence on the location already says what is not known.

**Link previews** (1200x630) show the country, the real number of sites and the sites themselves, hollow where only the area is known. They are seen at a third of their size, so they carry four texts at most.

## Motion

- Camera flight: 1.8 to 2.6 s depending on distance, ease-out, interruptible at any moment.
- UI state change: 120 to 180 ms.
- `prefers-reduced-motion`: the camera cuts instead of flying.
- Nothing animates to look alive. When nothing moves, the map stops rendering.

- Orbit around a locked site: 8° per second clockwise. Any input stops it, only the button starts it again. Hidden tabs pause it. Not automatic with reduced motion.
- Reticle brackets: contract once onto the target, 240 ms.
- Camera after a panel opens or closes: 200 ms.

**Declassification.** On the first open of a record, solid `--line` bars over the values wipe away left to right, 200 ms each and 40 ms apart, 700 ms at most for all. A value that is missing, still loading or already seen never gets a bar: a bar must never look like something is hidden. No bars with reduced motion.

## Voice

Terse, dry, factual. Short verbs. Controls say what they do. An error names what failed and what still works.

- Good: `CITY-LEVEL LOCATION. EXACT BUILDING NOT PUBLISHED.`
- Bad: `Oops! Something went wrong`

## Do's and Don'ts

### Do:

- **Do** let the map dominate every viewport.
- **Do** take every color from `src/lib/styles/tokens.css`.
- **Do** set text on `--site` or `--lock` in `--ground`.
- **Do** say `NO PUBLIC RECORD` in `--muted` where a fact has no public source.
- **Do** state a location's precision in words as well as in its marker.

### Don't:

- **Don't** use shadows or CSS glow on panels, buttons or text.
- **Don't** round corners.
- **Don't** put a small label above a heading or an accent bar on one side of a box.
- **Don't** use `--lock` for anything but the selected target.
- **Don't** use code rain, glitch text, scanlines, CRT curvature, skulls or staged access screens.
- **Don't** show invented numbers, signals, threat levels or log lines.
