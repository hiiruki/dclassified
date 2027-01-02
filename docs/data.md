# Data

How `static/data/` is made. The code is in `pipeline/`, the schemas in `src/lib/data/schema.ts`.

## Sources and terms

| Source | Used for | Terms |
|---|---|---|
| [OpenStreetMap](https://www.openstreetmap.org/copyright) through Overpass | Position, outline, name, operator, address, status, website | ODbL 1.0 |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | Label and official website of an operator | CC0 |
| `data/curated/*.json` | Facts operators publish themselves, each with a source link and a date | Facts, see the link on each |
| `data/operator-details.json` | Extra facts read on the operator's own site for a facility that already has its website URL: capacity, PUE, year built, tier, technical space, lot size, description, certifications, security and datasheet | Facts operators publish themselves, each entry links to its page and read date |
| `data/site-facts.json` | Capacity, PUE, tier, year built, technical space, certifications, a datasheet link and a description of one site, read on a page or document about one or many: the [German data center register](https://rechenzentrumsregister.bund.de/de/annual-reports/), the [Dutch reports under the Energy Efficiency Directive](https://www.rvo.nl/onderwerpen/energiebesparingsplicht/eed-auditplicht/rapportageplicht-datacentra), filings, fact sheets and operators' own lists. Keyed by ref, with the passage or row as `evidence` | Facts that authorities and operators publish, each entry links to its source and read date |
| `data/directory-facts.json` | The same fields, read from the running text of a directory listing that has no field for them. `quote` is the exact passage; the fact drops out when the listing no longer has it | As the listing |
| `data/operator-datasheets.json` | Facts read from the datasheet PDFs linked on those operator pages: capacity, PUE, year built, tier, technical space, lot size and certifications | Facts operators publish themselves, each entry links to the PDF and read date |
| `data/datasheets.json` | Offline mirror index for every datasheet URL on active records: status, file path under `/datasheets/...`, size, SHA-256, content type, read date and optional resolved/archived URL | Public datasheet PDFs linked by operators; PDFs live in R2, not git |
| `data/location-checks.json` | Independent geocoder checks for a site's address and position: source, result, distance, verdict and an agreed correction when two address-level sources agree | OpenStreetMap Nominatim, US Census Geocoder, BAN (France), postcodes.io (UK), Esri ArcGIS World Geocoder, optional Google Geocoding API via `GOOGLE_GEOCODING_API_KEY` |
| `data/directories/peeringdb.json` | Interconnection facilities: position, operator, address, description, year built, counts of networks, carriers and exchanges | Public data from [PeeringDB](https://www.peeringdb.com/), each entry links to its page |
| `data/directories/datacentermap.json` | Commercial sites: position, operator, address, status, description, capacity, PUE, year built, lot size, certifications, technical details, conveniences, security, a photograph | Public listings from [Data Center Map](https://www.datacentermap.com/), each entry links to its page |
| `data/directories/baxtel.json` | Commercial sites: position, operator, city, status, year built, PUE, utility, lot size, photographs | Public listings from [Baxtel](https://baxtel.com/), each entry links to its page |
| `data/directories/datacentreinfo.json` | Sites: address, city, capacity, PUE, tier, technical space, year opened, certifications, connectivity, technical details, sustainability, conveniences, security, description, datasheet. Position from OpenStreetMap's geocoder, at address or city precision; cities already in the dataset reuse their city centre | Public listings from [Data Centre Info](https://datacentreinfo.com/datacentres/), each entry links to its page |
| `data/logos.json`, `data/logos-baxtel.json` | Operator logos, keyed by the provider pages of [Datacenters.com](https://www.datacenters.com/providers) and company pages of [Baxtel](https://baxtel.com/data-centers) | Public provider and company listings; the published map is in `static/data/logos.json` |
| `data/logos-official.json` | Operator logos for companies missing from the catalogs above: the image an organisation uploaded to [PeeringDB](https://www.peeringdb.com/), the mark in the header of the operator's own website, the one on its [Data Center Map](https://www.datacentermap.com/) company page, or the P154 image of an exact Wikidata match on Wikimedia Commons | Public pages; each entry links to its page |
| `data/lost-hosts.json` | Domains that sources still give as a website: `taken` now belong to someone else, `gone` no longer exist. `pnpm hosts` rewrites `gone` | DNS answers of Cloudflare and Google, own review |
| `data/logos-rejected.json` | Images that were found but are not the operator's logo, with the reason. `pnpm verify:data` fails when one returns | Own review |
| [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) 5.1.2, 10m map units | Country of a position | Public domain |

**The files in `static/data/` and `data/ids.json` are a database derived from OpenStreetMap and are
available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Attribution: © OpenStreetMap
contributors.** The code is under its own license.

OpenStreetMap elements read: `telecom=data_center`, `building=data_center`,
`industrial=data_centre`, `construction:telecom=data_center`, `proposed:telecom=data_center`.

A lone OpenStreetMap point whose only tags are a data-center tag and a name is kept only when another
source lists the same site. Elements explicitly mapped as a shop, internet café, library, parking,
mast, tower, school, house or shed are skipped. Reviewed mis-tags are listed with their reason in
`data/osm-rejected.json`; `pnpm verify:data` checks that those references are not published.

## Running it

```sh
node pipeline/run.ts            # reads the live sources, refreshes pipeline/.cache/
node pipeline/run.ts --offline  # never touches the network, same result from the cache
SUMMARY_PATH=summary.md node pipeline/run.ts  # also writes the Markdown summary to a file
```

Requests go out one at a time with an identifying User-Agent. A busy or failing server is retried
with doubling waits, six times at most, or later when it sends `Retry-After`. A refusal, or a server
that asks for more than 15 minutes, ends the run with an error. A partial Overpass answer stops the run.
Natural Earth is downloaded once: the file is 13 MB, so it stays in the cache and out of the repository.

The run stops and writes nothing to `data/` or `static/data/` when:

- the number of active sites falls by more than 5% against `static/data/meta.json`
- a value does not fit the schema
- a site has no country
- the site index passes 800 KB gzipped
- `data/withheld.json` is missing, because withheld records would come back
- `data/ids.json` is missing while `static/data/details/` has files, because every URL would change

Files are written elsewhere first and then moved into place, the ID map last. A run that was
interrupted can be repeated. Only the very first run needs `static/data/details/` deleted for that.

OpenStreetMap facts carry the date of the map data Overpass reports, Wikidata facts the day they
were read. `meta.generated`, `quality.generated` and `index.generated` are the day the published
data last changed, not the day of the map snapshot. A run that finds nothing new keeps that date;
files stay as they are.

The refresh runs weekly on a runner without a cache and opens a pull request with the summary. A run
with everything to download took 18 seconds and 515 MB of memory.

 **Curated entries are not checked again by the refresh.** They keep the date a person read the
 operator's page. The summary counts those older than 180 days. To renew one, read its `source`
 again, correct the entry and set `accessed`.

**Operator pages.** `scripts/operator-pages.mjs` reads the facility pages that already appear in
a site's `website` claims. It only crawls a URL when exactly one site lists it, so a homepage or
campus page shared by several sites never lends its facts to one of them. The pages are fetched
politely (a common browser user agent, one request per host at a time and a short pause), cached
under `pipeline/.cache/operator-pages/`, and the facts found on each page go to
`data/operator-details.json` with the fetched URL and the date read. The pipeline attaches those
facts to the matching site where that field is still empty. Where a field holds only a directory
claim (Datacenter Map, Data Centre Info, Baxtel or PeeringDB), the operator's value is placed in
front and the directory claim stays after it; curated, OSM and other operator claims keep their
place. Run `node scripts/operator-pages.mjs` (add `--force` to refresh the
cache; `--dry-run` lists the targets) and then `node pipeline/run.ts --offline`.

**Registers, filings and lists.** `data/site-facts.json` is applied before the operator pages with
the same precedence. In the registers, IT power is the non-redundant connected load of the IT
(`NAL-IT`, `itPowerDemandInstalled`) and only fills an empty capacity. The Dutch file gives total and
IT energy; their quotient, which is how the directive defines PUE, is rounded to two decimals.
Values that cannot describe a running site are left out: a PUE above 2.6, a load of 1 kW, an IT load
below 15% of the site's. PUE of an AWS region or a Google campus stands in its curated entry as
`pue` with a source of its own. Microsoft publishes PUE per continent only, so its sites have none.

**Operator datasheets.** `scripts/operator-datasheets.mjs` follows the datasheet PDF links found on
operator pages, caches the PDFs under `pipeline/.cache/operator-datasheets/` and writes the facts
in `data/operator-datasheets.json`. It only asks for fields that are still empty or held only by a
directory claim, and the pipeline applies the same precedence as operator page facts. Run
`node scripts/operator-datasheets.mjs`, then `node scripts/operator-pages.mjs --prune` and
`node pipeline/run.ts --offline`. `node scripts/operator-pages.mjs --retry-failed` retries only
temporary failures (429/5xx/network), never blocked pages.


**Offline datasheet mirror.** `scripts/datasheets.mjs` reads every datasheet URL linked by active
records (910 URLs) and tries to keep a PDF for it. Valid PDFs go to `pipeline/.cache/datasheets/`
and the manifest `data/datasheets.json` records all URLs: `downloaded` with `/datasheets/<file>`,
bytes and SHA-256, `skipped` for non-direct links, or `not-pdf` when the server returns HTML.
`scripts/datasheets-browser.mjs` retries blocked hosts through a normal browser session and
`scripts/datasheets-wayback.mjs` tries public Wayback Machine snapshots for dead links; neither
bypasses a WAF or rotates identities. The manifest keeps the original URL, the public `resolvedUrl`
when a mirror redirect or archive copy was used, and the read date.
The PDFs are stored in the `dclassified-dc` R2 bucket under `datasheets/` and served by the Worker
at `/datasheets/<file>`; they are excluded from git and from the Pages build. Upload after a
refresh with `R2_PREFIX=datasheets node scripts/upload-dc-pages.ts pipeline/.cache/datasheets`
(needs the R2 credentials). The local cache can be deleted at any time; `pnpm verify:data` checks
the manifest and URL coverage, not the local cache.

**Location checks.** `pnpm locations` (`scripts/validate-locations.ts`) checks a site's address
against independent geocoders and stores the result in `data/location-checks.json`. Country sources
are preferred where they exist: the US Census Geocoder, the French BAN and postcodes.io for the UK;
ArcGIS World Geocoder and Nominatim/OSM cover other countries and cross-check flagged results. Both
are asked where one is far from the position of a directory, or where the source knows only the
city. A site that got another address is asked about again. A facility with an applied correction is
checked against its recorded pre-correction position, so re-running the script is repeatable. The
Google Geocoding API is used only when `GOOGLE_GEOCODING_API_KEY` (or `GOOGLE_MAPS_API_KEY`) is set;
Google Maps is never scraped. Requests use a project user agent, are cached under
`pipeline/.cache/location-checks/`, and are rate-limited. A location is corrected only when two
independent address-level geocoders agree within 100 m (300 m when only the city was known), the old
location came from a directory or only had city/country precision, and it differs by more than 150 m
from their agreement. The address must have a number, because without one they agree on the middle
of a street or a district. Buildings of one operator that share a campus address keep their own
positions unless these are more than 2 km off, because the address is often only the gate. A
position from one directory also gives way when two others agree on a place more than 1 km away and
no geocoder confirms the first. A corrected site is re-checked by `pnpm verify:data`; mismatches
stay visible for review instead of silently overwriting OpenStreetMap or operator coordinates.

**Validation and cleansing.** `pnpm verify:data` (`scripts/verify-data.ts`) checks every
generated schema and the consistency between `meta`, `quality`, the index, the profile, IDs and
withheld refs. Fact fields (`capacityMw`, `pue`, `yearBuilt`, `tier`, `technicalSpace`, `lotSize`,
`networks`, `carriers`, `ixs`) keep one claim: the pipeline keeps the most trusted claim and drops
older conflicting directory claims before validation, and the validator fails on any remaining
conflict. It also checks claim URLs and dates, placeholder names and operators, cross-source
conflicts, referenced photo files (local preview), and both logo variants against the catalog.
`pipeline/clean.ts` repairs every claim, active or removed. HTML codes, tags and broken letters are
put right, postcodes are taken out of city names, and a city has one spelling per country. What
says nothing or cannot be true is dropped, and the next claim is shown:

- a description such as `Please see the profile for further details`, or one that is on the sites of
  four operators or more
- a list that was read letter by letter, and an address that is `Undisclosed`
- a PUE of 1 or less, and a capacity that is the year next to it
- a future year on an operating site, and a past year on one that is planned or under construction

A listing of a whole campus does not give its capacity to one building when another listing names
that building. The validator fails on the texts, lists and facts above, and CI runs it for every
pull request and data refresh. Directory entries that are test/example listings or name a
placeholder operator (`Page not found`, `Unknown Company`, `N/A`, `Data Center`) are skipped or left
without an operator before dedupe. `scripts/sync-local-assets.ts` copies only photos and logos
referenced by the published dataset into `static/` for local preview, so stale files do not linger.

**Operator websites.** `data/operator-websites.json` records official operator websites for
operators whose sites lack one. Each entry names its source page and read date: pages captured by
the logo collector, checked homepages, and PeeringDB organisation records whose normalised name,
country and host match the operator. An entry is global or limited to one country.
`pipeline/websites.ts` fills only empty `website` claims and leaves existing claims first.
`pnpm verify:data` checks duplicates and lost domains.

**Directory snapshots come from slow crawls, not from the refresh.** PeeringDB answers one API call;
Data Center Map and Baxtel need a browser, paging and billions of requests that the weekly refresh
must not make. Their listings live in `data/directories/*.json`, committed with the date they were
read, and every run — including `pnpm data` and `--offline` — reads those files. A refresh reads
them as they are. To update one, run its script in `scripts/directories/` by hand
(`node scripts/directories/peeringdb.mjs`, `datacentermap.mjs`, `baxtel.mjs`,
`datacentreinfo.mjs`). Each resumes from `pipeline/.cache/directories/` and rewrites
`data/directories/<name>.json`. Data Centre Info behind Cloudflare takes a slow crawl through free
HTTP proxies (`DCI_PROXIES=<file>`); its positions come from OpenStreetMap's Nominatim search and
are cached in `pipeline/.cache/directories/datacentreinfo-geocode.json`.

A directory listing is a site like a curated one: its ref is `<file>:<key>`, every fact points to
the listing's URL, and its precision is `address` unless the entry names an OpenStreetMap
geocoder position and says otherwise (`precision`, `positionSource`). The fields a listing does
not have stay empty. Directory facts that mention physical security details are kept before
they reach a snapshot, because the project is also used by law enforcement.
Listings that name the same operator and building are grouped before they are matched against
mapped sites, so two directories that list one site become one, and each may add its own facts.
Where listings name one site too differently for the rules, such as `NSSC-Abuja` and `National
Shared Services Center`, a curated entry links them by ref in `same`. Use it only when a source
shows that they are one site.

Photographs in the snapshots are the directory's own URLs. `scripts/directories/photos.mjs` takes
each one once, stores it in the R2 bucket and writes the path `/photos/...` under which the Worker
serves it; a photo that cannot be taken is dropped from its snapshot. The record only keeps the
path, with the listing page as its source. The pages therefore show photos from this site and load
nothing from the directories.

Operator facility pages can also contribute a gallery. `data/operator-details.json` may list
official photograph URLs under `photos`; the pipeline writes them to
`/photos/operators/<website-slug>/<n>.<ext>`, and `scripts/directories/photos.mjs` downloads the
originals into the cache and uploads them to R2. Each photo claim keeps the operator page as its
source and read date. Exoscale's zone pages and OmaData's infrastructure gallery are the first
users of this path.

Operator logos work the same way. `scripts/directories/logos.mjs` crawls the Datacenters.com
provider list into `data/logos.json`; `scripts/directories/baxtel-logos.mjs` collects the company
logos from Baxtel's company pages into `data/logos-baxtel.json`, skipping names already covered
by the first catalog, including companies not yet matched to an operator in the dataset. Then
`scripts/directories/logo-masks.mjs` fetches each original at full resolution and writes two
cleaned 512 px WebP variants under `data/logos/`: a white-on-transparent mask in
`data/logos/operators/` and the original colours on a transparent ground in
`data/logos/color/`. Both are trimmed to the same bounding box, and the deploy job uploads what
changed to R2 under `/logos/operators/` and `/logos/color/`. The original 160 px copies are
archived outside git under `pipeline/.cache/directories/logos-original/`.

`scripts/directories/operator-logos.mjs` fills the gaps in `data/logos-official.json` and
`scripts/directories/operator-logos-wikidata.mjs` adds Wikidata; run the first again afterwards, it
reads the websites the second one found. For a mark missing from the header, give the operator's
entry in `pipeline/.cache/operator-logos/websites.json` a `logo` image URL and the `page` that
credits it instead of a website string. Use the operator's own artwork or a verified Wikimedia
file. Run the collector with `--only="Operator name"` to replace a cached miss.

Compare the original, mask on dark and colour version on light. Check the operator's identity,
not just its name: a header can also carry marks of customers, partners and new owners.
Rejected images go into `data/logos-rejected.json` so the next run tries the next source.

The pipeline matches the catalogs to operator names and publishes `static/data/logos.json` (name to
path and source page). An alias in `pipeline/logos.ts` comes first, then an entry with exactly the
operator's name, then the same name without its legal form, then one brand contained in the other.
The last step needs a word that is not common to many companies, and `MISTAKEN` lists the pairs that
pass it and are still two companies. Operators without a logo stay out of the file. The pages load only `/logos/...`, never
the provider sites. The mask is tinted by CSS (`--logo-invert` for light surfaces such as
print), so one file works on any background.

## What a record says

Every value is a claim with a source link and the day it was read. An empty list means no source
says anything. Nothing is filled in by guessing.

**Status.** `proposed`, `proposed:*` and `planned:*` tags give `planned`. `construction`,
`construction:*`, `building=construction` and `landuse=construction` give `construction`. When an
element has both, `planned` wins. A `start_date` or `opening_date` still to come gives `construction`
for a mapped building and `planned` for anything else. A year or month counts as to come only when
all of it is. Everything else is `operating`. Free text is never read for the status. Elements tagged `abandoned=yes`,
`disused=yes`, `demolished=yes` and the like, or with an `end_date` in the past, are left out and
listed in the summary.

Directories keep their published status. Data Center Map lifecycle stage `0` is `planned`, `1` is
`construction` and `2` is `operating`; listings marked uncertain, canceled or decommissioned are
left out. Baxtel's own status labels map operational to `operating`, construction to
`construction`, and planned or proposed to `planned`; listings without a known status are left out.

**Precision.**

| Value | Meaning |
|---|---|
| `building` | The element is an outline tagged `building=*`. The outline is the footprint |
| `address` | Any other mapped point or area. No footprint |
| `city` | A curated entry whose operator names no more than the city, or an element whose mapper wrote that the location is a guess. No footprint |
| `country` | A curated entry whose operator names no more than the country |

The second kind of `city` is read from `name`, `note`, `fixme` and `description`: "approximate
location", "location unknown", or a `fixme` asking for the exact location. The mapped position
stays. A note that only the outline or the boundary is approximate changes nothing: the building is
the right one, and its outline is still the best public record of it. The same goes for a note that
only the room or floor is unknown.

The position of an outline is a point inside it: the center, or the middle of the widest part next
to it when the center falls outside.

**Name.** From `name`. When that is not in Latin script, `name:en` or `int_name` is displayed and
the local name is kept as a second claim.

**Capacity.** A published value from curated operator lists or directories, with its source and
status. It can include built-out or planned capacity for sites that are planned or under
construction. The power tags in use on data centers (`it_power`, `input:electricity`,
`data_center:power`) are not defined on the OpenStreetMap wiki and are never used.

**Country.** From the position. A point off the coast takes the nearest country within 20 km. An
`addr:country` tag wins within 2 km of the border of the country it names, because the drawn borders
are not exact. Territories with an ISO code of their own keep it (`HK`, `GP`, `RE`, `SJ`). Kosovo is
`XK`. Areas ISO has no code for take the code of the country ISO places them in: Northern Cyprus is
`CY`, Somaliland is `SO`. Curated entries name their country themselves.

**Operator from the campus.** A building that names no operator takes the one named on the mapped
campus around it. The claim links to the campus. A building with a name takes it only when every
word of the name is a number, a general word such as "building", or known from the campus. A tenant
such as "CNRS" on a Data4 campus stays without an operator.

**Wikidata item.** Used only when it is the one most elements give for that operator name. When an
element gives the item and no operator name, the label of the item is displayed and the claim links
to the element, which is what ties the company to the site. A website is taken only when the item
has exactly one, or exactly one marked as preferred.

**Operators in the totals and on the map.** One company is counted once and shown in its most common
spelling. Spellings that differ in case, accents or legal form are one company. Names that also
differ in words such as "data center" need the same Wikidata item or the same main country, because
"Switch" and "Switch Datacenters" are two companies. Records keep the spelling of the source.

## Which claim is displayed

The first in the list:

1. what the operator publishes (curated files)
2. OpenStreetMap
3. Wikidata

Within one source the most recent comes first. At the same date, the element that gives the position
comes first. Different values are all kept. A website from Wikidata is the operator's own site, not
a page about the data center.

## One site, several records

The same site is often mapped more than once. Records are compared by where they are, by operator
and by what is left of the name without the operator and words such as "data center". A shared code
such as `AM3` makes two names the same. When each has a code the other lacks, they are different, also when
they share one: `MIL01 DC05` and `MIL01 DC10`. Otherwise 80% of
the words must match for "same" and 50% for "similar".

A code only counts between records of one operator. Codes are often an airport and a number, and
more than 20 operators have a `DFW1`. A directory lists a site once, so two of its listings are two
sites unless name or address is the same. Listings of different directories are joined nearest first,
and a group never takes in two numbered buildings such as `DC1` and `DC2`.

| Situation | Result |
|---|---|
| Point or smaller outline inside a building, or the same outline twice | Merged, unless operators or names disagree or do not decide |
| Point within 100 m of exactly one record with the same name, operators not in conflict | Merged |
| Area with exactly one site inside | Merged, unless operators, names or status differ or nothing connects the two |
| Area with several sites inside | A campus. The sites stay, the area is not published as a site |
| Two outlines side by side | Never merged. Separate buildings are separate sites |
| Cloud region | Never merged |

Pairs that might be one site stay apart and go to `data/review.json`:

- operators or names that conflict or do not decide, one inside the other
- the same name within 100 m, with different operators or several candidates
- the same operator within 100 m with a similar name, or within 50 m when a name says nothing
- a listed site that finds no single match, see below

### Sites from an operator's own list

Curated sites are compared after the mapped records have settled among themselves, because a point
from a street address is too coarse to say what an outline contains. The first rule that gives
exactly one mapped site merges the two. The distance is to the listed address, or to the center of
the city when the operator names only that.

| Rule | Same operator and | Address | City |
|---|---|---|---|
| Code | the same codes: `SG3`, `LON-1` = `LON1`, `AMS01` = `AMS1`, `FRA7` = `FRA VII` | 2 km | 50 km |
| Name | the same name, or city and number: `SAT3` = `San Antonio III` | 2 km | 50 km |
| Street | the same street and house number, with abbreviations written out | 500 m | 50 km |
| Place | inside its building or area, or next to its only site there | 100 m | never |
| Only one | one site listed and one mapped in the city, same status, names say no more than the city | never | 10 km |

- Where a mapped site names no operator, an address inside it is enough when it has no name either.
  Otherwise the codes must agree, within 500 m.
- Names that contradict each other never merge: other codes, `San Antonio III` and `IV`, `JB1 East`
  and `JB1 West`. `SYD10` and `Erskine Park 1` are two ways of counting and may merge by street.
- One listed site gets one mapped site and the other way round. The exception is a building mapped
  as `NVA1/NVA2/NVA3`: it stands for all three, its own name is displayed, and the
  capacity of a single one is left out.
- When several buildings with the same name stand within 500 m, the largest takes the listed site.
- A listed campus is not published when its buildings are mapped, like a mapped campus: its code is
  part of theirs (`MAD1` and `MAD1-DC02`), it has the name of the mapped grounds, or it is the only
  site listed in a city where all the operator has mapped stands within 2 km.
- The mapped record gives position, precision and outline. The operator's name and address are
  displayed first.

The operator is compared by name without legal form and general words, by its short form in
OpenStreetMap (`QTS`), and by Wikidata item. Digital Realty also answers to Interxion, Teraco,
Ascenty and MCデジタル・リアルティ, because its own list has their sites.

These go to `data/review.json` instead:

- several mapped sites fit, or several listed sites fit one mapped site
- the address is inside a building of another operator, or of the same one under another code
- the street address is that of a site with another code
- the same code within 2 km under another operator, which is often a site that was sold
- a site of the same operator within 500 m, or a mapped site without any name within 100 m
- a site listed by city, without a match, with a mapped site of that operator within 25 km

## IDs and slugs

`data/ids.json` holds every ID and slug ever given. They are public URLs, so entries are never
deleted, renumbered or renamed, also when the site gets a new name.

- A site is recognized by any source reference it shares with an entry.
- A new site gets the highest ID plus one. The slug is its name or operator plus the ID.
- A site that left every source gets a `removed` date. It leaves the map and the counts. Its last
  record stays in `static/data/details/`, and it gets the same ID back if it returns.
- When two sites turn out to be one, the lowest ID in use stays. The other gets a `removed` date and
  `mergedInto` with the ID that stayed. If they are separated again, it gets its ID back.
- A site that turns out to be a campus of published sites gets a `removed` date too.

## Withheld records

`data/withheld.json` lists records left out on request:

```json
[{ "ref": "osm:way/123", "reason": "Asked for by the owner", "date": "2027-01-02" }]
```

`ref` is a source reference of the site, as in `data/ids.json`. The file is public, so the reason
must not name the site or a person.

Then run `pnpm data` and commit its files in the same pull request. The entry alone changes nothing,
and the build fails while a withheld record is still in `static/data/`.

- The whole site is left out, whatever sources it has. The withheld element is still compared with
  the others, because that is how its other sources are found. References found this way are added
  to the entry in `data/ids.json`, so the site stays out when one source disappears.
- The record leaves `static/data/` and `data/review.json`, also when the site had been removed before.
  The summary gives the references only.
- When another record may be the same site, but not surely, it stays published. The summary names it,
  so that a person can decide to list it too.
- The ID stays in `data/ids.json` with a `removed` date, and the page says that the record is
  withheld.
- A withheld campus gives its operator to no building. The buildings on it are sites of their own:
  list each one that should go.
- Taking the entry out brings the site back under its old ID and slug, as long as a source has it.

What this cannot do:

- **The slug is a permanent public address and usually contains the name.** It stays in
  `data/ids.json` and in the address of the page.
- A curated entry stays in `data/curated/` until someone deletes it there. Keep its reference in
  `data/withheld.json` all the same.
- Git keeps earlier versions of every file, and OpenStreetMap keeps its own record.
- Cloudflare Pages keeps earlier deployments, previews too, each under its own address. Delete those
  that still show the record with `wrangler pages deployment delete <id>`.
- Someone can map the site anew. If nothing ties the new element to the old one, it is published
  until it is listed too. The summary says when a withheld element has left its source.

## Files

| File | Content |
|---|---|
| `static/data/index.json` | What the map, the filter and the list need, active sites only, and the retired IDs for old links |
| `static/data/slugs.json` | Map of every public site slug to its numeric ID, for compare links |
| `static/data/search.json` | What else a site can be found by: address, other names and operators |
| `static/data/meta.json` | Totals |
| `static/data/profile.json` | Filterable facts per active site: capacity, PUE, year built, tier and security count |
| `static/data/quality.json` | Field and source coverage counts shown on the data quality page |
| `static/data/changes.json` | Added, removed and changed sites since the baseline, appended each run with its run date |
| `static/data/countries/<CC>.json` | Light JSON of the active sites in one country |
| `static/data/operators/<slug>.json` | Light JSON of the active sites of one operator with two or more sites |
| `static/data/details/<country>.json` | Full records, removed sites included; large countries are split into numbered files such as `US-1.json`..`US-5.json` |
| `static/data/details-index.json` | Maps a site ID to its split detail file, when the country is split |
| `data/changes.json` | The persistent change log; `static/data/changes.json` mirrors it |
| `data/ids.json` | IDs, slugs and source references |
| `data/review.json` | Uncertain pairs, for a person to look at |
| `data/withheld.json` | References left out on request |

## Known gaps

- Fewer than half of the sites name their city. The others are not found by it, neither in search nor in
  the list. The city is not derived from the position, because that would be a guess.
- OpenStreetMap is uneven. A country with few sites here may just have few mappers. Wrongly tagged
  elements whose tags do not name another feature still come through. Bare points need another
  source or they are left out.
- About one record in five has no name and about one in three no operator.
- City and country records can repeat sites that are also mapped. They count in the totals.
- Redrawing a point as a building gives it a new reference in OpenStreetMap. The site then gets a new
  ID and the old one is marked removed. The same happens to an area once several buildings are mapped
  inside it.
- There is no way yet to record the answer to a pair in `data/review.json`.
- Untagged sites within about 2 km of a land border can get the neighbor's code.
- Natural Earth draws borders as they are controlled. Crimea resolves to `RU` (no site there now) and
  part of Western Sahara to `MA`.
- A mapped campus under construction or planned is not shown when several sites inside it are, even
  if those are all operating.
- An area and the building inside it are two records while their status differs. The pair is in
  `data/review.json`.
- Some operators list sites by city only while their mapped buildings carry no name or code. Both are
  shown: Scala in São Paulo, CtrlS in Mumbai, EdgeConneX in Dublin, Google in Northern Virginia.
- Tenants listed at a carrier hotel, such as Cologix in the Dallas Infomart, are sites beside the
  building.
- Whether a location is a guess is only known when the mapper wrote so in words the pipeline knows.
