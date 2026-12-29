# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Infrastructure engineers, network people, students and journalists who want to know where the internet physically is. They arrive from a shared link, usually on a laptop, often on a phone. Their job: find a data center, see where it stands, and check who says so.

## Product Purpose

DCLASSIFIED is a public, full-screen 3D map of the world's data centers built only on public data. It succeeds when a visitor can go from the whole globe to one site, read what is publicly known about it, and follow every fact to its source.

## Positioning

Most data center maps show pins. DCLASSIFIED shows the actual building where its outline is public, and says how precisely every other location is known. A city-level record is never presented as a building.

## Operating Context

- Used in a browser, on desktop and phone, without an account.
- Views are passed around as links, so the URL carries the state of the map.
- Works as static files on any host. The hosting target is a free plan.
- The dataset is rebuilt from its sources by a build-time pipeline and reviewed as a diff.

## Capabilities and Constraints

Milestones, each finished before the next starts:

| Version | Scope | State |
|---|---|---|
| 0.1.0 | World and network scales, site markers with precision, data pipeline | Done |
| 0.2.0 | Lock onto a site: flight, orbit, footprint, record with sources | Done |
| 0.3.0 | Search, filters, camera readout, session log, list view | Done |
| 0.4.0 | Facility pages, about page, social images, corrections, weekly data refresh | Done |
| 1.0.0 | Accessibility audit, adaptive quality, full test pass | Planned, needs owner approval |

Constraints:

- Global scope. No country is favored in the name, copy or data model. The interface is in English.
- Public information only. Nothing from private knowledge, employment, customers or leaks.
- Physical security details from public sources are kept, including guards, access, cameras, perimeters and fire suppression. Private or leaked information stays out.
- Unknown stays unknown. The product never fills a gap with a guess.
- No accounts, cookies, tracking or location request on load.
- No backend. Everything ships as static files at zero hosting cost.
- OpenStreetMap, OpenMapTiles and OpenFreeMap attribution stays visible on the map at every size.

Terminology:

- **Site**: one data center on the map.
- **Region**: a cloud region an operator publishes without naming its buildings. Not one data center.
- **Precision**: how exactly a location is known: `building`, `address`, `city` or `country`.
- **Claim**: one value with its source and access date. A fact can have several claims.
- **NO PUBLIC RECORD**: no allowed source publishes this fact.
- **Locked**: a selected `building` or `address`. The camera is on the exact place.
- **Page of a site**: `/dc/<slug>`, permanent, readable without JavaScript.
- **Retired**: a site that left every source or was merged into another. Its page stays and says so.
- **Withheld**: a record left out on request. Only a notice stays at its address.
- **Marked**: a selected `city` or `country`. The exact place is not published, and the map does not pretend otherwise.

## Brand Commitments

- Name: DCLASSIFIED. Repository: `dclassified`.
- Tagline: "The cloud has an address."
- Voice: terse, dry, factual. Short verbs. Controls say what they do. No role-play, no jokes in errors.

## Evidence on Hand

- `static/data/`: the published dataset. `static/data/meta.json` holds the current totals; quote numbers from there only.
- `data/curated/`: facts operators publish themselves, each with a source URL and access date.
- There are no users, testimonials, press, usage figures or live deployment yet. Do not invent any.

## Product Principles

1. Every fact links to a public source.
2. Say how precise a location is, and never look more certain than the source.
3. Show only real numbers and real events.
4. Keep both claims when sources disagree, and choose the displayed one by a documented rule.
5. Public URLs, IDs and slugs do not break.

## Accessibility & Inclusion

- WCAG 2.2 AA. Everything works by keyboard and at 200% zoom and 320px width.
- Meaning never depends on color alone.
- `prefers-reduced-motion` is respected.
- A visitor whose browser cannot draw the map gets the list view with a plain explanation. It has the same sites, filters and records.
