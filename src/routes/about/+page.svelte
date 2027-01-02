<script lang="ts">
	import { PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import { PRECISIONS, type Precision, STATUSES, type Status } from '#lib/data/schema.ts';
	import { count } from '#lib/hud/count.ts';
	import Glyph from '#lib/hud/Glyph.svelte';
	import { jsonLd } from '#lib/read/json-ld.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { REPO_URL, SITE_URL, TILES_URL } from '$app/env/public';
	import { asset, resolve } from '$app/paths';

	let { data } = $props();

	const { meta, version } = $derived(data);
	const path = resolve('/about');
	const index = asset('data/index.json');
	const profile = asset('data/profile.json');
	const quality = asset('data/quality.json');
	const form = `${REPO_URL}/issues/new?template=correction.yml`;
	const ODBL = 'https://opendatacommons.org/licenses/odbl/1-0/';

	const PRECISION_NOTE: Record<Precision, string> = {
		building: 'The outline of the building itself is mapped.',
		address: 'The site is known as a point or an area, not as one building.',
		city: 'Only the city or area can be placed. The marker is not the site.',
		country: 'No city is on record. The marker is not the site.'
	};
	const STATUS_NOTE: Record<Status, string> = {
		operating: 'Orange, with a solid center.',
		construction: 'Yellow, with a half filled center.',
		planned: 'Yellow, with an empty center.'
	};

	const description = $derived(
		`Where the data on ${count(meta.total)} data centers and cloud regions comes from, how exactly each place is known, what is missing, and how to correct or remove a record.`
	);
	const dataset = $derived({
		'@context': 'https://schema.org',
		'@type': 'Dataset',
		name: 'DCLASSIFIED dataset',
		description: `${count(meta.total)} data centers and cloud regions in ${meta.countries} countries, built only on public data. Each has a location, how exactly that location is known, and a source for every fact.`,
		url: new URL(path, SITE_URL).href,
		license: ODBL,
		dateModified: meta.generated,
		distribution: {
			'@type': 'DataDownload',
			name: 'Site index',
			description: 'Name, operator, city, country, position, precision and status of every site.',
			encodingFormat: 'application/json',
			contentUrl: new URL('/data/index.json', SITE_URL).href
		},
		isBasedOn: [
			'https://www.openstreetmap.org/copyright',
			'https://www.wikidata.org/wiki/Wikidata:Licensing',
			'https://www.peeringdb.com/',
			'https://www.datacentermap.com/',
			'https://baxtel.com/',
			'https://datacentreinfo.com/datacentres/',
			'https://www.datacenters.com/',
			'https://www.naturalearthdata.com/about/terms-of-use/'
		]
	});
</script>

<Head title="About the data and its sources · DCLASSIFIED" {description} {path} />

<svelte:head>
	{@html jsonLd(dataset)}
</svelte:head>

<Page about>
	<h1>About DCLASSIFIED</h1>
	<div class="prose">
		<p>
			DCLASSIFIED is a map of the world's data centers, built only on public data. It shows
			{count(meta.total)} data centers and cloud regions in {count(meta.countries)} countries, with
			{count(meta.operators)} operators on record. It draws the actual building where its outline is
			public, and says how exactly every other place is known.
		</p>
		<p>
			A cloud region is not one data center. Operators publish its name and often its city, but
			rarely its buildings, so it is never shown as a building.
		</p>
	</div>

	<section>
		<h2>How exactly a place is known</h2>
		<div class="prose">
			<p>
				The shape of a marker is its precision. A marker for a city or a country stands at the
				center of that area, or where a mapper guessed. It does not mean that a data center stands
				at that point.
			</p>
		</div>
		<ul class="key">
			{#each PRECISIONS as precision (precision)}
				<li>
					<Glyph {precision} status="operating" />
					<span class="name">{PRECISION_LABEL[precision]}</span>
					<span class="number">{count(meta.precision[precision])} sites</span>
					<span class="note">{PRECISION_NOTE[precision]}</span>
				</li>
			{/each}
		</ul>
		<div class="prose">
			<p>Its color and filling are the status. A dashed marker has no filling, only the color.</p>
		</div>
		<ul class="key">
			{#each STATUSES as status (status)}
				<li>
					<Glyph precision="building" {status} />
					<span class="name">{STATUS_LABEL[status]}</span>
					<span class="number">{count(meta.status[status])} sites</span>
					<span class="note">{STATUS_NOTE[status]}</span>
				</li>
			{/each}
		</ul>
	</section>

	<section>
		<h2>Where the data comes from</h2>
		<dl class="sources">
			<div>
				<dt><a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a></dt>
				<dd>Places, building outlines, names, operators, addresses, status, websites</dd>
				<dd><a href={ODBL}>ODbL 1.0</a>, © OpenStreetMap contributors</dd>
			</div>
			<div>
				<dt>Operators' own pages</dt>
				<dd>Cloud regions, sites, addresses, capacity and status they publish themselves</dd>
				<dd>Facts, each with a link to the page and the date it was read</dd>
			</div>
			<div>
				<dt>Public registers</dt>
				<dd>
					IT power, PUE and computer room area that operators report by law to
					<a href="https://rechenzentrumsregister.bund.de/de/annual-reports/">Germany</a>
					and
					<a
						href="https://www.rvo.nl/onderwerpen/energiebesparingsplicht/eed-auditplicht/rapportageplicht-datacentra"
					>
						the Netherlands
					</a>
				</dd>
				<dd>Facts, each links to the register</dd>
			</div>
			<div>
				<dt><a href="https://www.peeringdb.com/">PeeringDB</a></dt>
				<dd>
					Interconnection facilities, their operators, addresses, notes, year built and counts of
					networks, carriers and exchanges, and logos of organisations
				</dd>
				<dd>Public data, each entry links to its page</dd>
			</div>
			<div>
				<dt><a href="https://www.datacentermap.com/datacenters/">Data Center Map</a></dt>
				<dd>Commercial sites, their operators, addresses, descriptions and company logos</dd>
				<dd>Public listings, each entry links to its page</dd>
			</div>
			<div>
				<dt><a href="https://baxtel.com/">Baxtel</a></dt>
				<dd>
					Sites, their operators, cities, status, year built, PUE, utility, lot size and company
					logos
				</dd>
				<dd>Public listings and company pages, each entry links to its page</dd>
			</div>
			<div>
				<dt><a href="https://datacentreinfo.com/datacentres/">Data Centre Info</a></dt>
				<dd>
					Sites, design power, technical space, tier, year opened, certifications, connectivity,
					technical details and descriptions
				</dd>
				<dd>Public listings, each entry links to its page and the operator page it checked</dd>
			</div>
			<div>
				<dt><a href="https://www.datacenters.com/providers">Datacenters.com</a></dt>
				<dd>Operator logos</dd>
				<dd>Public provider listing, each logo links to its provider page</dd>
			</div>
			<div>
				<dt><a href="https://www.wikidata.org/wiki/Wikidata:Licensing">Wikidata</a></dt>
				<dd>Operators and their websites, center points of cities and countries</dd>
				<dd>CC0</dd>
			</div>
			<div>
				<dt><a href="https://www.naturalearthdata.com/about/terms-of-use/">Natural Earth</a></dt>
				<dd>The country of a position, coastlines</dd>
				<dd>Public domain</dd>
			</div>
		</dl>
		<div class="prose">
			<p>
				The streets and buildings around the sites are OpenStreetMap data too, prepared by
				<a href="https://openfreemap.org">OpenFreeMap</a> in the schema of
				<a href="https://openmaptiles.org/">OpenMapTiles</a>.
			</p>
		</div>
	</section>

	<section>
		<h2>When sources disagree</h2>
		<div class="prose">
			<p>
				Every value keeps its source. When there are several, all of them stay in the record and the
				first one in this order is displayed:
			</p>
			<ol>
				<li>what the operator publishes</li>
				<li>OpenStreetMap</li>
				<li>Wikidata</li>
				<li>PeeringDB</li>
				<li>Data Centre Info</li>
				<li>Data Center Map</li>
				<li>Baxtel</li>
			</ol>
			<p>
				Within one source the most recent value comes first. Where no source says anything, the
				record says “No public record”. Nothing is filled in by guessing.
			</p>
		</div>
	</section>

	<section>
		<h2>Known gaps</h2>
		<ul class="prose bullets">
			<li>
				OpenStreetMap is uneven. A country with few sites here may just have few mappers, and
				wrongly tagged elements come through as they are.
			</li>
			<li>Many sites have no name, operator or city on record.</li>
			<li>
				Some sites have a published address but no position on record. They are marked at the center
				of their city or area.
			</li>
			<li>
				A site that an operator lists by city only can appear twice: once in the city, and once as a
				mapped building that nobody could match to it. Both are in the totals.
			</li>
			<li>Some companies inside a shared building are sites of their own beside the building.</li>
			<li>
				A site counts as operating when nothing in its source says that it is planned or under
				construction. Where that source is OpenStreetMap, the record says “Operating, as far as
				mapped”.
			</li>
			<li>
				Several large operators appear only as far as OpenStreetMap has them, because the terms of
				their websites do not allow their own lists to be used.
			</li>
			<li>
				Directories overlap each other and OpenStreetMap. Listings that name the same site are
				joined, but sites a directory places wrongly can still stand twice.
			</li>
			<li>
				The country follows from the position, and borders are drawn as they are controlled. Close
				to a border it can be wrong.
			</li>
		</ul>
	</section>

	<section>
		<h2>What is left out on purpose</h2>
		<ul class="prose bullets">
			<li>Private knowledge and leaks.</li>
			<li>Listings without a position or a country.</li>
		</ul>
		<div class="prose">
			<p>
				Security details that a public source publishes are kept, including access control,
				surveillance, staffing, perimeter, fire suppression and resilience facts. Private or leaked
				security information is never accepted.
			</p>
		</div>
	</section>

	<section id="corrections">
		<h2>Correct or remove a record</h2>
		<div class="prose">
			<p>
				If the site comes from OpenStreetMap, change it there. The page of the site links to the
				editor. The change arrives here with the next weekly refresh of the data, and every other
				map gets it too.
			</p>
			<p>
				For everything else, use the <a href={form}>correction form</a> on GitHub, which needs an
				account there. A new or changed fact needs a public source. Reports are public, so leave
				personal data out.
			</p>
			<p>
				To ask for a removal, choose “Remove this record” in the same form and say why. It needs no
				source. A withheld record leaves the map, the list and the published data, and its page only
				says that it was withheld. Some things stay: the address of that page, which usually
				contains the name, the reference to the source, the earlier versions in the public history
				of the repository, older copies of this site until they are deleted, and the entry in
				OpenStreetMap, which has its own rules.
			</p>
		</div>
	</section>

	<section>
		<h2>Privacy</h2>
		<div class="prose">
			<p>
				No accounts, no cookies, no tracking, and no request for your location. If you turn off
				single-key shortcuts, that choice is kept in your browser and sent to no one.
			</p>
			<p>
				Two other parties take part when you visit. Cloudflare hosts this site and answers every
				request. The map loads its streets from {new URL(TILES_URL).host}, which therefore receives
				your IP address and the areas you look at. The list, the pages of the sites and this page
				load nothing from there.
			</p>
		</div>
	</section>

	<section>
		<h2>Version and licenses</h2>
		<dl class="sources">
			<div>
				<dt>Version</dt>
				<dd>{version}</dd>
				<dd><a href="{REPO_URL}/blob/main/CHANGELOG.md">Changelog</a></dd>
			</div>
			<div>
				<dt>Views</dt>
				<dd>
					<a href={resolve('/stats')}>Statistics</a> ·
					<a href={resolve('/quality')}>Data quality</a> ·
					<a href={resolve('/sources')}>Sources</a>
				</dd>
				<dd>
					<a href={resolve('/countries')}>Countries</a> ·
					<a href={resolve('/changes')}>Dataset changes</a> ·
					<a href={resolve('/timeline')}>Year built</a>
				</dd>
			</div>
			<div>
				<dt>Data</dt>
				<dd>Last changed <time datetime={meta.generated}>{meta.generated}</time></dd>
				<dd>
					<a href={ODBL}>ODbL 1.0</a>, <a href={index}>site index as JSON</a>,
					<a href={profile}>filter profile</a>, <a href={quality}>data quality</a>,
					<a href={resolve('/changes')}>changes</a>,
					<a href="{REPO_URL}/tree/main/static/data">full records on GitHub</a>
				</dd>
				<dd>
					Light JSON per <a href={asset('data/countries/US.json')}>country</a> and operator lives
					under <code>/data/countries/</code> and <code>/data/operators/</code>; the list page
					exports the current view as CSV and GeoJSON.
				</dd>
			</div>
			<div>
				<dt>Code</dt>
				<dd><a href={REPO_URL}>Repository on GitHub</a></dd>
				<dd>MIT License</dd>
			</div>
		</dl>
	</section>
</Page>

<style>
	h1 + .prose {
		margin-top: 1.5rem;
	}

	section {
		margin-top: 3rem;
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	.prose > * + * {
		margin-top: 0.75rem;
	}

	.prose:is(ul) {
		list-style: square;
	}

	.prose:is(ul),
	ol {
		padding-left: 1.5rem;
	}

	li::marker {
		color: var(--muted);
	}

	.key,
	.sources {
		max-width: 52rem;
		margin-block: 1.25rem;
	}

	.key li,
	.sources > div {
		display: grid;
		column-gap: 1rem;
		padding-block: 0.625rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	.key li {
		grid-template-columns: auto 1fr auto;
	}

	.name,
	dt {
		font-weight: 700;
	}

	.number {
		font-variant-numeric: tabular-nums;
	}

	.note,
	dd + dd {
		color: var(--muted);
	}

	.key .note {
		grid-column: 2 / -1;
	}

	@media (pointer: coarse) {
		dl a {
			display: inline-block;
			line-height: 2.75rem;
		}
	}

	@media (min-width: 48em) {
		.key li {
			grid-template-columns: auto 9rem 1fr 6rem;
		}

		.key .note {
			grid-column: 3;
			grid-row: 1;
		}

		.key .number {
			grid-column: 4;
			text-align: right;
		}

		.sources > div {
			grid-template-columns: 12rem 1fr 1fr;
		}
	}
</style>
