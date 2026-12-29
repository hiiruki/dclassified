<script lang="ts">
	import { countryName, STATUS_LABEL } from '#lib/data/labels.ts';
	import type { Facility } from '#lib/data/schema.ts';
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import External from '#lib/record/External.svelte';
	import { sourceLabel } from '#lib/record/facts.ts';
	import Head from '#lib/seo/Head.svelte';
	import { NO_FILTER } from '#lib/state/filter.ts';
	import { linkTo } from '#lib/state/link.ts';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const page = $derived(data.page);
	const first = $derived(page.sites[0] as Facility);
	const operator = $derived(page.name);
	const description = $derived(
		`${count(page.sites.length)} data centers operated by ${operator} in ${count(page.countries.length)} countries.`
	);
	const path = $derived(resolve('/operator/[slug]', { slug: page.slug }));
</script>

<Head title="{page.name} · DCLASSIFIED" {description} {path} />

<Page>
	<h1><bdi>{page.name}</bdi></h1>
	<div class="prose">
		<p>
			{count(page.sites.length)} sites in {count(page.countries.length)} countries.
			{#if page.capacityMw > 0}
				{count(Number(page.capacityMw.toFixed(1)))} MW of published capacity across
				{count(page.capacitySites)} sites.
			{/if}
		</p>
	</div>

	{#if page.logo}
		<figure class="logo">
			<img
				src={page.logo.path}
				width={page.logo.width}
				height={page.logo.height}
				alt="Logo of {operator}"
				loading="lazy"
				decoding="async"
			>
			<figcaption>
				Operator logo from
				<External href={page.logo.source}>{sourceLabel(page.logo.source)}</External>
			</figcaption>
		</figure>
	{/if}

	<p class="actions">
		<a href={linkTo(resolve('/list'), { filter: { ...NO_FILTER, operator } })}> Open as list </a>
		<a href={linkTo(resolve('/'), { filter: { ...NO_FILTER, operator } })}>Open on the map</a>
	</p>

	{#if page.years.length > 0}
		<section>
			<h2>Timeline of first published years</h2>
			<ul class="years">
				{#each page.years as [year, amount] (year)}
					<li>
						<a href={linkTo(resolve('/list'), { filter: { ...NO_FILTER, built: year } })}>{year}</a>
						<span>{count(amount)}</span>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	<section>
		<h2>Sites</h2>
		{#each page.countries as [code, sites] (code)}
			<h3>{countryName(code)} <span class="muted">{count(sites.length)}</span></h3>
			<ul class="sites">
				{#each sites.toSorted((a, b) =>
					(a.name[0]?.value ?? '').localeCompare(b.name[0]?.value ?? '')
				) as site (site.id)}
					<li>
						<a href={resolve('/dc/[slug]', { slug: site.slug })} data-sveltekit-reload>
							{site.name[0]?.value ?? operator}
						</a>
						<span class="muted">
							{STATUS_LABEL[site.status[0]?.value ?? 'operating']}
							{#if site.capacityMw?.[0]?.value}
								· {site.capacityMw[0].value} MW
							{/if}
						</span>
					</li>
				{/each}
			</ul>
		{/each}
	</section>

	{#if first}
		<p class="note">
			First listed site:
			<a href={resolve('/dc/[slug]', { slug: first.slug })} data-sveltekit-reload>{first.slug}</a>.
		</p>
	{/if}
</Page>

<style>
	h1 {
		overflow-wrap: anywhere;
	}

	.logo {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 1.5rem 0 0;
	}

	.logo img {
		display: block;
		max-width: 10rem;
		max-height: 3rem;
		width: auto;
		height: auto;
		padding: 0.375rem;
		border: 1px solid var(--line);
		background: var(--text);
		object-fit: contain;
	}

	.logo figcaption,
	.muted,
	.note {
		color: var(--muted);
		font-size: 0.75rem;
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

	.actions a:hover {
		background: var(--signal);
		color: var(--ground);
	}

	section {
		margin-top: 2.5rem;
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	h3 {
		margin: 1.25rem 0 0.5rem;
		font-size: 1rem;
	}

	.years,
	.sites {
		list-style: none;
	}

	.years {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.years li {
		display: flex;
		align-items: baseline;
		gap: 0.25rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--line);
	}

	.years span {
		color: var(--muted);
		font-size: 0.75rem;
	}

	@media (pointer: coarse) {
		.years li {
			min-height: 2.75rem;
		}

		.years a,
		.sites a,
		.note a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}

	.sites li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.75rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		overflow-wrap: anywhere;
	}
</style>
