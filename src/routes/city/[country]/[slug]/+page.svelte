<script lang="ts">
	import { PRECISION_LABEL } from '#lib/data/labels.ts';
	import { PRECISIONS } from '#lib/data/schema.ts';
	import { inCountry } from '#lib/facility/words.ts';
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { NO_FILTER } from '#lib/state/filter.ts';
	import { linkTo } from '#lib/state/link.ts';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const page = $derived(data.page);
	const place = $derived(`${page.name}, ${inCountry(page.country)}`);
	const path = $derived(
		resolve('/city/[country]/[slug]', { country: page.countrySlug, slug: page.slug })
	);
	const filter = $derived({ ...NO_FILTER, country: page.country, city: page.name });
	const listLink = (operator: string | null = null) =>
		linkTo(resolve('/list'), {
			filter: { ...NO_FILTER, country: page.country, city: page.name, operator }
		});
	const mapLink = $derived(linkTo(resolve('/'), { filter }));
	const percent = (known: number, total: number) =>
		total === 0 ? '0%' : `${Math.round((known / total) * 100)}%`;
	const description = $derived(
		`${count(page.total)} sites in ${page.name}, ${inCountry(page.country)}. Precision, capacity, PUE and year-built coverage.`
	);
	const capacity = (value: number | null) =>
		value === null ? 'No capacity on record' : `${count(value)} MW`;
</script>

<Head
	title={`Data centers in ${page.name} · DCLASSIFIED`}
	{description}
	{path}
	country={page.country}
/>

<Page>
	<h1>Data centers in {page.name}</h1>
	<div class="prose">
		<p>
			{count(page.total)}
			{page.total === 1 ? 'site' : 'sites'} on record in {place}, with
			{count(page.operators)}
			{page.operators === 1 ? 'operator' : 'operators'}.
		</p>
	</div>

	<p class="actions">
		<a href={mapLink}>Open on the map</a>
		<a href={listLink()}>Open as list</a>
		<a href={resolve('/country/[code]', { code: page.countrySlug })}>
			Country page for {inCountry(page.country)}
		</a>
	</p>

	<section>
		<h2>Precision</h2>
		<ul class="counts">
			{#each PRECISIONS as precision (precision)}
				<li>
					<span>{PRECISION_LABEL[precision]}</span>
					<span class="number">{count(page.precision[precision])}</span>
				</li>
			{/each}
		</ul>
	</section>

	<section>
		<h2>Coverage</h2>
		<ul class="counts">
			<li>
				<span>Published capacity</span>
				<span class="number">
					{count(page.capacity)} of {count(page.total)} sites
					<span class="muted">({percent(page.capacity, page.total)})</span>
				</span>
			</li>
			<li>
				<span>PUE</span>
				<span class="number">
					{count(page.pue)} of {count(page.total)} sites
					<span class="muted">({percent(page.pue, page.total)})</span>
				</span>
			</li>
			<li>
				<span>Year built</span>
				<span class="number">
					{count(page.yearBuilt)} of {count(page.total)} sites
					<span class="muted">({percent(page.yearBuilt, page.total)})</span>
				</span>
			</li>
		</ul>
	</section>

	<section>
		<h2>Sites</h2>
		<ul class="named sites">
			{#each page.sites as site (site.id)}
				<li>
					<span class="site">
						<a href={resolve('/dc/[slug]', { slug: site.slug })} data-sveltekit-reload>
							{site.name}
						</a>
						{#if site.operator}
							<span class="muted">{site.operator}</span>
						{/if}
					</span>
					<span class="muted">{capacity(site.capacityMw)}</span>
				</li>
			{/each}
		</ul>
		{#if page.total > page.sites.length}
			<p class="note">
				Showing the largest {page.sites.length} of {count(page.total)} sites by published capacity.
				<a href={listLink()}>Open all as a list</a>.
			</p>
		{/if}
	</section>

	<section>
		<h2>
			Operators
			<span class="muted">{count(page.operators)}</span>
		</h2>
		{#if page.topOperators.length > 0}
			<ul class="named">
				{#each page.topOperators as [operator, sites] (operator)}
					<li>
						<a href={listLink(operator)}><bdi>{operator}</bdi></a>
						<span class="muted">{count(sites)}</span>
					</li>
				{/each}
			</ul>
			{#if page.operators > page.topOperators.length}
				<p class="note">Showing the largest {page.topOperators.length} operators.</p>
			{/if}
		{:else}
			<p class="note">No operator is on record.</p>
		{/if}
	</section>
</Page>

<style>
	h1 {
		overflow-wrap: anywhere;
	}

	.named a,
	.named bdi {
		min-width: 0;
	}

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
		transition:
			background-color 150ms,
			color 150ms;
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

	.counts,
	.named {
		list-style: none;
		max-width: 48rem;
	}

	.counts li,
	.named li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		overflow-wrap: anywhere;
	}

	.site {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.25rem 0.75rem;
		min-width: 0;
	}

	.counts .number,
	.named .muted,
	.note {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.note {
		margin-top: 0.5rem;
	}

	@media (pointer: coarse) {
		.named a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}
</style>
