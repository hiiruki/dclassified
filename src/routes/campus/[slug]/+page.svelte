<script lang="ts">
	import { PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import type { CampusPage } from '#lib/facility/campus.ts';
	import { inCountry } from '#lib/facility/words.ts';
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { formatHash } from '#lib/state/hash.ts';
	import { linkTo } from '#lib/state/link.ts';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const campus = $derived(data.page as CampusPage);
	const heading = $derived(
		campus.address
			? `Sites at ${campus.address}`
			: campus.city
				? `Sites in one building in ${campus.city}`
				: 'Sites in one building'
	);
	const active = $derived(campus.sites.filter((site) => site.removed === null));
	const path = $derived(resolve('/campus/[slug]', { slug: campus.slug }));
	const mapLink = $derived(active[0] ? linkTo(resolve('/'), { lock: active[0].id }) : null);
	const listLink = $derived.by(() => {
		if (active.length === 1) return resolve('/list');
		const ids = active.map(({ id }) => id).join(',');
		const params = new URLSearchParams({ sites: ids });
		return `${resolve('/list')}${formatHash(params)}`;
	});
	const compareLink = $derived.by(() => {
		if (active.length < 2) return null;
		const slugs = active
			.slice(0, 4)
			.map(({ slug }) => slug)
			.join(',');
		return `${resolve('/compare')}?sites=${slugs}`;
	});
	const description = $derived(
		`${count(campus.active)} sites sharing one address or building${campus.address ? ` at ${campus.address}` : ''}.`
	);
</script>

<Head title={`${heading} · DCLASSIFIED`} {description} {path} country={campus.country} />

<Page>
	<h1>{heading}</h1>
	<div class="prose">
		<p>
			{count(campus.active)}
			{campus.active === 1 ? 'active site' : 'active sites'} on record in
			{inCountry(campus.country)}. This page groups records that share the same normalized address
			within 1.5 km, or sit within 30 m in one building. It is not an operator's campus claim.
		</p>
		{#if campus.removedCount > 0}
			<p>
				{count(campus.removedCount)}
				{campus.removedCount === 1 ? 'site in this group is' : 'sites in this group are'} no longer
				listed. Their records stay available below.
			</p>
		{/if}
	</div>

	<p class="actions">
		{#if mapLink}
			<a href={mapLink}>Open on the map</a>
		{/if}
		{#if active.length > 0}
			<a href={listLink}>Open as list</a>
		{/if}
		{#if compareLink}
			<a href={compareLink}>Compare</a>
		{/if}
	</p>

	<section>
		<h2>Summary</h2>
		<ul class="facts">
			<li>
				<span>Active sites</span>
				<span class="number">{count(campus.active)}</span>
			</li>
			<li>
				<span>Operators</span>
				<span class="number">{count(campus.operators.length)}</span>
			</li>
			<li>
				<span>Published capacity</span>
				<span class="number">
					{#if campus.capacitySites > 0}
						{count(Number(campus.capacityMw.toFixed(1)))} MW
						<span class="muted">
							{campus.capacitySites} of {campus.active} sites report a value
						</span>
					{:else}
						No site reports a value
					{/if}
				</span>
			</li>
			{#if campus.address}
				<li>
					<span>Address</span>
					<span class="number">{campus.address}</span>
				</li>
			{/if}
			{#if campus.city}
				<li>
					<span>City</span>
					<span class="number">{campus.city}</span>
				</li>
			{/if}
		</ul>
	</section>

	<section>
		<h2>Sites</h2>
		<ul class="sites">
			{#each campus.sites as site (site.id)}
				<li class={{ removed: site.removed !== null }}>
					<a href={resolve('/dc/[slug]', { slug: site.slug })} data-sveltekit-reload>
						{site.name ?? site.operator ?? 'Unnamed site'}
					</a>
					<span class="meta">
						{site.operator ?? 'Operator not on record'} · {STATUS_LABEL[site.status]} ·
						{PRECISION_LABEL[site.precision]} precision
						{#if site.capacityMw !== null}
							· {count(site.capacityMw)} MW
						{/if}
						{#if site.removed}
							· No longer listed since {site.removed}
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</section>
</Page>

<style>
	h1 {
		overflow-wrap: anywhere;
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

	.facts,
	.sites {
		list-style: none;
		max-width: 48rem;
	}

	.facts li,
	.sites li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		overflow-wrap: anywhere;
	}

	.number,
	.meta {
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.meta {
		flex-basis: 100%;
	}

	.sites .removed a {
		color: var(--muted);
	}

	@media (pointer: coarse) {
		.sites a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}
</style>
