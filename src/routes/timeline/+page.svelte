<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { NO_FILTER } from '#lib/state/filter.ts';
	import { linkTo } from '#lib/state/link.ts';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const description = $derived(
		`Data centers by year built: ${count(data.dated)} of ${count(data.total)} sites have a published year. Pick a year to see every site built by then.`
	);
</script>

<Head title="Year built · DCLASSIFIED" {description} path={resolve('/timeline')} />

<Page>
	<h1>Data centers by year built</h1>
	<div class="prose">
		<p>
			{count(data.dated)} of {count(data.total)} sites have a published opening year. Pick a year to
			see every site built by then on the list and map. Sites without a year are left out of a year
			filter.
		</p>
	</div>
	{#if data.years.length === 0}
		<p class="note">No site has a published year built yet.</p>
	{:else}
		<ul class="years">
			{#each data.years as { year, count: sites } (year)}
				<li>
					<a href={linkTo(resolve('/list'), { filter: { ...NO_FILTER, built: year } })}>
						<span class="year">{year}</span>
						<span class="bar" aria-hidden="true"></span>
						<span class="number" title="Built by this year">{count(sites)}</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</Page>

<style>
	.years {
		list-style: none;
		margin-top: 2rem;
		max-width: 48rem;
	}

	.years li {
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	.years a {
		display: grid;
		grid-template-columns: 4rem 1fr auto;
		align-items: center;
		gap: 0.75rem;
		min-height: 2.75rem;
		text-decoration: none;
	}

	.years a:hover {
		color: var(--signal);
	}

	.year {
		font-variant-numeric: tabular-nums;
	}

	.number {
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.bar {
		height: 0.5rem;
		max-width: 100%;
		background: var(--site);
		opacity: 0.75;
	}

	.note {
		margin-top: 2rem;
		color: var(--muted);
	}
</style>
