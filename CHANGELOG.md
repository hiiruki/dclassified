# Changelog

## [1.8.0](https://github.com/hiiruki/dclassified/compare/v1.7.0...v1.8.0) (2027-01-01)


### Features

* **data:** enrich operator details, dedupe sites and mirror datasheets ([1a120f0](https://github.com/hiiruki/dclassified/commit/1a120f00f3b15de235964e568e6ec09af0ad91198ae7dec62b183e1bf5824107))
* **data:** fill and audit the operator logos ([5881d87](https://github.com/hiiruki/dclassified/commit/5881d87af280f968201001112f3785f288f0545e8fd370ddd291db595968b826))
* **map:** add a flat map and links that carry the site card ([44ed0f3](https://github.com/hiiruki/dclassified/commit/44ed0f3c67703d09c3f6f7631232665a227cef6f1eaf75982f0c64e077d79acf))
* **record:** link the archived copy of a datasheet ([71fdad6](https://github.com/hiiruki/dclassified/commit/71fdad6e126800925c7fffaf5685a34fdd1b03ced497ba98c116c0cf9837a62e))


### Bug fixes

* **data:** drop expired domains and placeholder operators ([b28cfb0](https://github.com/hiiruki/dclassified/commit/b28cfb0e5beac053be77708b0e1a0a51811bcece2f15a64cd848469bcf0b0d57))

## [1.7.0](https://github.com/hiiruki/dclassified/compare/v1.6.0...v1.7.0) (2026-12-31)


### Features

* **data:** enrich dataset, validate locations and refresh logos ([935c7f8](https://github.com/hiiruki/dclassified/commit/935c7f832dbb3d695a6098532885ae4d69e3bcd6dbc93788d433d1180155a6b6))

## [1.6.0](https://github.com/hiiruki/dclassified/compare/v1.5.1...v1.6.0) (2026-12-31)


### Features

* add site share cards, city pages, feed and print styles ([#25](https://github.com/hiiruki/dclassified/issues/25)) ([6a4c2f9](https://github.com/hiiruki/dclassified/commit/6a4c2f907f59d557ec424c8e2ac54a917d4c1d8fea3083f218132c4f9200ca30))

## [1.5.1](https://github.com/hiiruki/dclassified/compare/v1.5.0...v1.5.1) (2026-12-31)


### Bug fixes

* **data:** correct status and enrich directory details ([ec785a7](https://github.com/hiiruki/dclassified/commit/ec785a711c3e8ddad34922177f2aae56c714c571ecd594e5cdd0e1c93cec3c3b))

## [1.5.0](https://github.com/hiiruki/dclassified/compare/v1.4.0...v1.5.0) (2026-12-30)


### Features

* **map:** add capacity, radius, campus and sources features ([d16aea7](https://github.com/hiiruki/dclassified/commit/d16aea75289dddd27e0c05c09d4ef7d87574d9c8b6f9ace1d50ecc1aa646d81c))

## [1.4.0](https://github.com/hiiruki/dclassified/compare/v1.3.0...v1.4.0) (2026-12-30)


### Features

* add dataset statistics and fix list toolbar ([#18](https://github.com/hiiruki/dclassified/issues/18)) ([98c3854](https://github.com/hiiruki/dclassified/commit/98c385472f6f65e71f8c8f694c464ef9ccf58cd112dfa8d72134314dd4b47d5b))

## [1.3.0](https://github.com/hiiruki/dclassified/compare/v1.2.0...v1.3.0) (2026-12-30)


### Features

* add viewport bounds, coordinate search and country index ([#16](https://github.com/hiiruki/dclassified/issues/16)) ([dccd19f](https://github.com/hiiruki/dclassified/commit/dccd19f3c0cfcb2f4a83104c63861980736372b436a0ae47a9d5aa30c3df05da))

## [1.2.0](https://github.com/hiiruki/dclassified/compare/v1.1.0...v1.2.0) (2026-12-30)


### Features

* **map:** add site density heatmap ([b8313ff](https://github.com/hiiruki/dclassified/commit/b8313ff51da0261a886852b1588a164179e6adc0841c21ec7c2fa971bb9d36f9))

## [1.1.0](https://github.com/hiiruki/dclassified/compare/v1.0.0...v1.1.0) (2026-12-30)

### Features

- Country overview pages at `/country/<code>`, with coverage for capacity, PUE and year built, and links to the filtered map and list.
- Compare pages at `/compare?sites=...`, with picker, fact table and straight-line distances between exact points.
- My location is off by default and asks for GPS permission only after a click, then shows nearby sites and a map marker.
- Map display panel: known-capacity coverage grid and cluster weight moved out of the filter.
- Measure straight-line distance with a labelled line, keyboard-friendly URL state and boundary safeguards.
- Cluster inspector can open the cluster sites in the list view.
- Filter, phone masthead, timeline, map control rail and notices compacted for small screens.

## [1.0.0](https://github.com/hiiruki/dclassified/compare/v0.4.0...v1.0.0) (2026-12-29)


### Features

* add anti-scraping policy and bot headers ([#10](https://github.com/hiiruki/dclassified/issues/10)) ([238396a](https://github.com/hiiruki/dclassified/commit/238396a4c2561b7f6d303642e0d425e13a281ac0a28621f437cf0345519e2bdf))
* **data:** add data centre info listings and operator logos ([#6](https://github.com/hiiruki/dclassified/issues/6)) ([ebe937c](https://github.com/hiiruki/dclassified/commit/ebe937c7ce6fbc1ba54bb0264b693337a19753158d30dbf716e63bccdb20df1d))
* **data:** complete Data Centre Info and enrich directories ([#9](https://github.com/hiiruki/dclassified/issues/9)) ([a2db1b4](https://github.com/hiiruki/dclassified/commit/a2db1b4211ea8ed1a8e931b16054761197cd990d3a7b6cbbac1c97cb197a5e11))
* **data:** extend the data centre info snapshot ([#8](https://github.com/hiiruki/dclassified/issues/8)) ([1edbc45](https://github.com/hiiruki/dclassified/commit/1edbc459f4d9d512f41f2d127aae056a490dddb69d06dd1154bbedd58f368751))
* **data:** pull directory listings and serve pages from r2 ([#4](https://github.com/hiiruki/dclassified/issues/4)) ([93a1e45](https://github.com/hiiruki/dclassified/commit/93a1e4564d8095df22ddc63d619e6478358bee594fa41d489a2f525f561ba689))
* **map:** add cluster inspector, timeline, relations and 1.0 quality ([#12](https://github.com/hiiruki/dclassified/issues/12)) ([18a87e7](https://github.com/hiiruki/dclassified/commit/18a87e7f994ef22d00a90961c439263f97b953fde98366b8dd2cfc551fdd92ba))


### Bug fixes

* decompress r2 pages in the worker before the edge encodes them ([#7](https://github.com/hiiruki/dclassified/issues/7)) ([152154d](https://github.com/hiiruki/dclassified/commit/152154ddeaf0387c7162503bc20d2f0a6646957e4b8ce8e932fe90381c4a35e3))
* improve accessibility and page performance ([#11](https://github.com/hiiruki/dclassified/issues/11)) ([22112fc](https://github.com/hiiruki/dclassified/commit/22112fca31d707656150b099178ca69fad710e414dc5e691017cbeaca470094a))

## 0.4.0 (2026-12-28)

### Features

- Every site has a page of its own at `/dc/<slug>`, with all facts, their sources and the outline of the building. It needs no JavaScript, and its address never changes.
- An about page says where the data comes from, how exactly a place is known, what is missing, and how to correct or remove a record.
- Shared links show a preview with a map of the country and its number of sites.
- Every record links to its page, to OpenStreetMap for editing, and to a correction form.
- Records can be withheld on request.
- The data is refreshed every week, after a person has reviewed the changes.

### Bug fixes

- A site that only counts as operating because OpenStreetMap does not say otherwise is now shown as "Operating, as far as mapped".
- Opening a link to another site in the same tab no longer leaves the map at the first one.

## 0.3.0 (2026-12-28)

### Features

- Search for sites, operators, cities and countries, also with typos and without accents. `/` opens it.
- Filter by operator, country, status and precision. The filter is part of the link.
- A list of all sites at `/list`, which can be sorted and searched, and works without WebGL.
- A readout of the camera, and a log of what happened in the session.
- Old links to a site that was merged or removed say what became of it.

## 0.2.0 (2026-12-28)

### Features

- Lock onto a site: the camera flies there, marks the building and orbits it.
- The record of a site shows every public fact with its source, and what other sources say instead.
- A site known only by its city or country is marked, never shown as a building.
- Several sites at one point open as a list.
- A link holds the camera and the selected site.

## 0.1.0 (2026-12-28)

### Features

- A 3D map from the globe down to single buildings, with roads drawn as glowing lines.
- Data centers and cloud regions from OpenStreetMap, Wikidata and the operators' own pages.
- The shape of a marker says how exactly a place is known, its color says whether the site operates, is being built or is planned.
- Coastlines and sites stay visible when the detailed map cannot be loaded.
