<script lang="ts">
	import { onMount } from 'svelte';
	import {
		comparePairs,
		compareSiteId,
		MAX_COMPARE,
		parseCompareTokens,
		resolveCompareSites
	} from '#lib/compare/compare.ts';
	import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import { loadDataset, type Site, siteTitle } from '#lib/data/sites.ts';
	import { formatMeters } from '#lib/facility/nearby.ts';
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { linkTo } from '#lib/state/link.ts';
	import { asset, resolve } from '$app/paths';

	const FACTS: { label: string; value: (site: Site) => string | null }[] = [
		{ label: 'Operator', value: (site) => site.operator },
		{ label: 'Status', value: (site) => STATUS_LABEL[site.status] },
		{ label: 'Precision', value: (site) => PRECISION_LABEL[site.precision] },
		{ label: 'City', value: (site) => site.city },
		{ label: 'Country', value: (site) => countryName(site.country) },
		{
			label: 'Capacity',
			value: (site) =>
				site.capacityMw != null
					? `${new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(site.capacityMw)} MW`
					: null
		},
		{ label: 'PUE', value: (site) => (site.pue != null ? String(site.pue) : null) },
		{
			label: 'Year built',
			value: (site) => (site.yearBuilt != null ? String(site.yearBuilt) : null)
		},
		{ label: 'Tier', value: (site) => site.tier ?? null },
		{
			label: 'Security facts',
			value: (site) =>
				site.securityCount != null && site.securityCount > 0
					? `${count(site.securityCount)} facts`
					: null
		}
	];

	let allSites = $state.raw<Site[] | null>(null);
	let slugs = $state.raw<Record<string, number> | null>(null);
	let tokens = $state<string[]>([]);
	let query = $state('');
	let failed = $state(false);
	let announcement = $state('');

	const selected = $derived(allSites ? resolveCompareSites(allSites, tokens, slugs) : []);
	const pairs = $derived(comparePairs(selected));
	const matches = $derived.by(() => {
		if (!allSites || !query.trim() || selected.length >= MAX_COMPARE) return [];
		const needle = query.trim().toLowerCase();
		const chosen = new Set(selected.map(({ id }) => id));
		return allSites
			.filter(
				(site) =>
					!chosen.has(site.id) &&
					[siteTitle(site), site.operator, site.city, countryName(site.country)].some((value) =>
						value?.toLowerCase().includes(needle)
					)
			)
			.slice(0, 8);
	});

	const mapLink = (site: Site) => linkTo(resolve('/'), { lock: site.id });

	function sync() {
		const params = new URLSearchParams(location.search);
		if (tokens.length > 0) params.set('sites', tokens.join(','));
		else params.delete('sites');
		const search = params.toString();
		history.replaceState(
			history.state,
			'',
			`${location.pathname}${search ? `?${search}` : ''}${location.hash}`
		);
	}

	function add(site: Site) {
		if (tokens.length >= MAX_COMPARE || selected.some(({ id }) => id === site.id)) return;
		tokens = [...tokens, String(site.id)];
		query = '';
		sync();
		announcement = `${siteTitle(site)} added. ${selected.length} of ${MAX_COMPARE} sites.`;
	}

	function remove(site: Site) {
		tokens = tokens.filter((token) => compareSiteId(token, slugs) !== site.id);
		sync();
		announcement = `${siteTitle(site)} removed.`;
	}

	onMount(() => {
		let gone = false;
		(async () => {
			try {
				const known = await loadDataset(asset('data/index.json'));
				const initial = parseCompareTokens(new URLSearchParams(location.search).get('sites'));
				let map: Record<string, number> | null = null;
				if (initial.some((token) => !/^\d+$/.test(token))) {
					try {
						const response = await fetch(asset('data/slugs.json'));
						if (response.ok) map = (await response.json()) as Record<string, number>;
					} catch {
						// Slug links need this file; numeric links still work.
					}
				}
				if (gone) return;
				allSites = known.sites;
				slugs = map;
				tokens = initial;
			} catch {
				if (!gone) failed = true;
			}
		})();
		return () => {
			gone = true;
		};
	});
</script>

<Head
	title="Compare data centers · DCLASSIFIED"
	description="Compare two to four data center sites side by side: operator, status, capacity, PUE, year built, tier, security facts and straight-line distance."
	path={resolve('/compare')}
/>

<Page>
	<h1>Compare data centers</h1>
	<div class="prose">
		<p>
			Choose two to four sites and compare their published facts. Missing facts stay empty; no
			ranking or score is added.
		</p>
	</div>

	{#if failed}
		<p class="error" role="status">
			The site list did not load. Check the connection, then reload.
		</p>
	{:else if !allSites}
		<p class="note" role="status">Loading sites.</p>
	{/if}

	<section class="picker" aria-label="Add a site">
		<label for="compare-search" class="label">Add a site</label>
		<input
			id="compare-search"
			type="search"
			placeholder="Name, operator, city or country"
			autocomplete="off"
			autocapitalize="off"
			spellcheck="false"
			disabled={!allSites || selected.length >= MAX_COMPARE}
			bind:value={query}
		>
		{#if selected.length >= MAX_COMPARE}
			<p class="note">Four sites selected. Remove one to add another.</p>
		{:else if query.trim() && allSites}
			{#if matches.length > 0}
				<ul class="matches">
					{#each matches as site (site.id)}
						<li>
							<button type="button" onclick={() => add(site)}>
								<span class="title">{siteTitle(site)}</span>
								<span class="meta">
									{[site.operator, site.city, countryName(site.country)]
										.filter(Boolean)
										.join(' · ')}
								</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="note">No matching site.</p>
			{/if}
		{/if}
	</section>

	{#if selected.length > 0}
		<fieldset class="chosen">
			<legend class="unseen">Selected sites</legend>
			{#each selected as site (site.id)}
				<span class="chip">
					<a href={mapLink(site)}>{siteTitle(site)}</a>
					<button type="button" aria-label="Remove {siteTitle(site)}" onclick={() => remove(site)}>
						Remove
					</button>
				</span>
			{/each}
		</fieldset>
		{#if selected.length === 1}
			<p class="note">Add one more site to compare.</p>
		{/if}
		<div class="scroll">
			<table>
				<caption>
					Site comparison
				</caption>
				<thead>
					<tr>
						<th scope="col">Field</th>
						{#each selected as site (site.id)}
							<th scope="col">{siteTitle(site)}</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each FACTS as fact (fact.label)}
						<tr>
							<th scope="row">{fact.label}</th>
							{#each selected as site (site.id)}
								<td class={{ missing: fact.value(site) === null }}>
									{fact.value(site) ?? 'No public record'}
								</td>
							{/each}
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		{#if pairs.length > 0}
			<section class="distances" aria-label="Straight-line distances">
				<h2>Straight-line distances</h2>
				<ul>
					{#each pairs as { a, b, meters } (`${a.id}-${b.id}`)}
						<li>
							<span>{siteTitle(a)} ↔ {siteTitle(b)}</span>
							<span class="number">{formatMeters(meters)}</span>
						</li>
					{/each}
				</ul>
				<p class="note">
					Straight-line distance between published points, not network latency. City and country
					points are approximate.
				</p>
			</section>
		{/if}
	{:else if allSites}
		<p class="note">No sites selected yet. Search above to add one.</p>
	{/if}
	<p class="status" role="status">{announcement}</p>
</Page>

<style>
	h1 {
		overflow-wrap: anywhere;
	}

	.note,
	.error {
		margin-top: 0.75rem;
		color: var(--muted);
		font-size: 0.75rem;
	}

	.error {
		color: var(--fault);
	}

	.picker {
		display: grid;
		gap: 0.375rem;
		max-width: 42rem;
		margin-top: 2rem;
	}

	.picker input {
		width: 100%;
		min-height: 2.75rem;
		padding-inline: 0.75rem;
		border: 1px solid var(--line);
		border-radius: 0;
		background: var(--panel);
		color: var(--text);
		font: inherit;
	}

	.picker input:disabled {
		cursor: default;
		opacity: 0.6;
	}

	.picker input::placeholder {
		color: var(--muted);
		opacity: 1;
	}

	@media (pointer: coarse) {
		.picker input {
			font-size: 1rem;
		}
	}

	.matches {
		border: 1px solid var(--line);
		background: var(--panel);
	}

	.matches li + li {
		border-top: 1px solid var(--line);
	}

	.matches button {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0.5rem 0.75rem;
		text-align: start;
		cursor: pointer;
	}

	.matches button:hover {
		color: var(--signal);
	}

	.matches button:focus-visible {
		outline-offset: -2px;
	}

	.title {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.meta {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.chosen {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		min-width: 0;
		margin-top: 1.5rem;
		border: 0;
	}

	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.5rem;
		border: 1px solid var(--line);
		padding-left: 0.5rem;
	}

	.chip a {
		min-height: 2.75rem;
		line-height: 2.75rem;
	}

	/* biome-ignore lint/style/noDescendingSpecificity: chip controls after match buttons */
	.chip button {
		min-height: 2.75rem;
		padding-inline: 0.5rem;
		border-left: 1px solid var(--line);
		color: var(--muted);
		font-size: 0.75rem;
		cursor: pointer;
	}

	.chip button:hover {
		color: var(--signal);
	}

	.chip button:focus-visible {
		outline-offset: -2px;
	}

	.scroll {
		margin-top: 1rem;
		overflow-x: auto;
		border: 1px solid var(--line);
	}

	table {
		width: 100%;
		min-width: 38rem;
		border-collapse: collapse;
		text-align: start;
	}

	caption {
		padding: 0.5rem 0.75rem;
		color: var(--muted);
		font-size: 0.75rem;
		text-align: start;
	}

	th,
	td {
		padding: 0.625rem 0.75rem;
		border-top: 1px solid var(--line);
		vertical-align: top;
		text-align: start;
		overflow-wrap: anywhere;
	}

	thead th {
		font-weight: 700;
	}

	tbody th {
		color: var(--muted);
		font-weight: 500;
	}

	.missing {
		color: var(--muted);
	}

	.distances {
		margin-top: 2rem;
	}

	.distances h2 {
		margin-bottom: 0.5rem;
		font-size: 1.125rem;
		font-weight: 700;
	}

	.distances ul {
		max-width: 42rem;
	}

	/* biome-ignore lint/style/noDescendingSpecificity: distance rows after match rows */
	.distances li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding-block: 0.375rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	.number {
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.status {
		margin-top: 1rem;
		color: var(--muted);
		font-size: 0.75rem;
	}
</style>
