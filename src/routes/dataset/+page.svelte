<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { REPO_URL } from '$app/env/public';
	import { resolve } from '$app/paths';

	let { data } = $props();

	const files = [
		[
			'/data/index.json',
			'Every active site: id, name, operator, place, status, precision and position.'
		],
		[
			'/data/profile.json',
			'Filterable facts by site ID: capacity, PUE, year built, tier and security.'
		],
		['/data/meta.json', 'Current totals and the date of the last refresh.'],
		['/data/quality.json', 'How many sites publish each field, and per source family.'],
		['/data/changes.json', 'Sites added, removed and changed between refreshes.'],
		['/data/search.json', 'Extra names, addresses and aliases the search reads.'],
		['/data/details-index.json', 'Which file holds the full record of a site.'],
		[
			null,
			'/data/details/',
			'Full records by country or shard, with a source and access date for every claim.'
		],
		[null, '/data/countries/', 'Light per-country site lists behind the country pages.'],
		[null, '/data/operators/', 'Light per-operator site lists behind the operator pages.'],
		['/data/logos.json', 'Operator logo paths and credits.'],
		['/data/image-sizes.json', 'Pixel dimensions of photos and logos.']
	] as const;
</script>

<Head
	title="Dataset files · DCLASSIFIED"
	description="Where to get the public data center dataset, its schema, license and refresh date."
	path={resolve('/dataset')}
/>

<Page>
	<h1>Dataset files</h1>
	<div class="prose">
		<p>
			Every page is built from these static files. Snapshot of
			<time datetime={data.generated}>
				{data.generated}
			</time>: {count(data.total)} active sites.
		</p>
		<p>
			The data is under the
			<a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a>, with
			OpenStreetMap attribution. The schema is
			<a href="{REPO_URL}/blob/main/src/lib/data/schema.ts">src/lib/data/schema.ts</a>.
		</p>
	</div>

	<p class="actions">
		<a href={resolve('/changes.xml')}>Atom feed of changes</a>
		<a href={resolve('/stats')}>Dataset statistics</a>
		<a href={resolve('/quality')}>Data quality</a>
		<a href={resolve('/sources')}>Sources</a>
	</p>

	<section>
		<h2>Files</h2>
		<ul class="files">
			{#each files as [href, label, what] (label ?? href)}
				<li>
					{#if href}
						<a {href}><code>{href}</code></a>
						<span>{label}</span>
					{:else}
						<code>{label}</code>
						<span>{what}</span>
					{/if}
				</li>
			{/each}
		</ul>
	</section>

	<section>
		<h2>Notes</h2>
		<div class="prose">
			<p>
				The files are plain static JSON with no key or account. Unknown values are absent or null,
				never zero. A field with several claims keeps every claim with its source and access date.
			</p>
			<p>
				The <a href={resolve('/list')}>list view</a> exports the current rows as CSV or GeoJSON,
				including filters and map bounds.
			</p>
		</div>
	</section>
</Page>

<style>
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1.5rem;
	}

	.actions a {
		display: grid;
		place-items: center;
		min-height: 2.75rem;
		padding: 0.25rem 1rem;
		border: 1px solid var(--line);
		text-decoration: none;
	}

	@media (hover: hover) {
		.actions a:hover {
			background: var(--signal);
			color: var(--ground);
		}
	}

	section {
		margin-top: 2.5rem;
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	.files {
		list-style: none;
		max-width: 48rem;
	}

	.files li {
		display: grid;
		grid-template-columns: minmax(0, 16rem) minmax(0, 1fr);
		gap: 0.25rem 1rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		overflow-wrap: anywhere;
	}

	.files span {
		color: var(--muted);
		font-size: 0.75rem;
	}

	code {
		font: inherit;
	}

	@media (pointer: coarse) {
		.files a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}

	@media (max-width: 34em) {
		.files li {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
