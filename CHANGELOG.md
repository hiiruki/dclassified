# Changelog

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
