<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const countries = $derived(data.countries);
	const percent = (known: number, total: number) =>
		total === 0 ? '0%' : `${Math.round((known / total) * 100)}%`;
	const description = $derived(
		`Sites, operators, location precision and capacity, PUE and year-built coverage for ${count(countries.length)} countries.`
	);
</script>

<Head title="Data centers by country · DCLASSIFIED" {description} path={resolve('/countries')} />

<Page>
	<h1>Countries</h1>
	<div class="prose">
		<p>
			Every country with at least one site on record. Coverage is the share of a country's sites
			with a published value.
		</p>
	</div>

	<ul class="countries">
		{#each countries as country (country.code)}
			<li>
				<a href={resolve('/country/[code]', { code: country.slug })}><bdi>{country.name}</bdi></a>
				<span class="counts">
					{count(country.total)} {country.total === 1 ? 'site' : 'sites'} ·
					{count(country.operators)} {country.operators === 1 ? 'operator' : 'operators'}
				</span>
				<span class="coverage">
					Capacity {percent(country.capacity, country.total)} · PUE
					{percent(country.pue, country.total)} · Year built
					{percent(country.yearBuilt, country.total)}
				</span>
			</li>
		{/each}
	</ul>
</Page>

<style>
	.countries {
		margin-top: 2rem;
		list-style: none;
	}

	.countries li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		overflow-wrap: anywhere;
	}

	.countries a {
		min-width: 0;
	}

	.counts,
	.coverage {
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.coverage {
		flex-basis: 100%;
	}

	@media (pointer: coarse) {
		.countries a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}

	@media (min-width: 48em) {
		.countries li {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto auto;
			column-gap: 1.5rem;
		}

		.coverage {
			flex-basis: auto;
		}
	}
</style>
