<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { loadFacility } from '#lib/data/details.ts';
	import type { Facility } from '#lib/data/schema.ts';
	import { createSiteSearch, type SiteSearch } from '#lib/data/search.ts';
	import { type Dataset, loadDataset, type Site, siteTitle } from '#lib/data/sites.ts';
	import Attribution from '#lib/hud/Attribution.svelte';
	import { count, sitesText } from '#lib/hud/count.ts';
	import Filters from '#lib/hud/Filters.svelte';
	import { toCsv, toGeoJson } from '#lib/list/export.ts';
	import Message from '#lib/list/Message.svelte';
	import SiteTable from '#lib/list/SiteTable.svelte';
	import { COLUMNS, type Column, type Sort, sortSites } from '#lib/list/sort.ts';
	import { hasWebGL2 } from '#lib/map/support.ts';
	import type Record from '#lib/record/Record.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { type Bounds, inBounds, readBounds } from '#lib/state/bounds.ts';
	import { applyFilter, type Filter, isFiltered, NO_FILTER } from '#lib/state/filter.ts';
	import { hashParams, replaceHash } from '#lib/state/hash.ts';
	import { linkTo, type Resolved, readLink, resolveLink, writeLink } from '#lib/state/link.ts';
	import { asset, resolve } from '$app/paths';

	let { data } = $props();

	const PAGE = 100;

	let table = $state<SiteTable>();
	let dataset = $state.raw<Dataset | null>(null);
	let failed = $state(false);
	/** Assumed until the browser says otherwise, so that hardly anyone sees the link go. */
	let hasMap = $state(true);
	let filter = $state.raw<Filter>(NO_FILTER);
	let bounds = $state.raw<Bounds | null>(null);
	let camera = $state<string | null>(null);
	let siteIds = $state.raw<Set<number> | null>(null);
	let target = $state.raw<{ site: Site; facility: Promise<Facility> } | null>(null);
	let problem = $state.raw<Resolved['problem']>(null);
	let RecordPanel = $state.raw<typeof Record>();
	let announcement = $state('');

	let query = $state('');
	/** Place of each site in the answer to the query, best first. Null without one. */
	let found = $state.raw<Map<number, number> | null>(null);
	let findFailed = $state(false);

	let chosenSort = $state.raw<Sort>({ column: 'name', descending: false });
	/** A new query starts with the best match, until the visitor sorts. */
	let byRelevance = $state(false);
	let limit = $state(PAGE);

	const sort = $derived(found && byRelevance ? null : chosenSort);
	/** Every other order falls back on this one for equal values. */
	const byName = $derived(
		dataset ? sortSites(dataset.sites, { column: 'name', descending: false }) : []
	);
	const filteredSites = $derived.by(() => {
		const filtered = applyFilter(byName, filter);
		return siteIds ? filtered.filter(({ id }) => siteIds?.has(id)) : filtered;
	});
	const bounded = $derived.by(() => {
		const view = bounds;
		return view ? filteredSites.filter((site) => inBounds(site, view)) : filteredSites;
	});
	const matching = $derived.by(() => {
		const ranks = found;
		return ranks ? bounded.filter(({ id }) => ranks.has(id)) : bounded;
	});
	const rows = $derived.by(() => {
		if (sort) return sortSites(matching, sort);
		const rank = ({ id }: Site) => found?.get(id) ?? 0;
		return matching.toSorted((a, b) => rank(a) - rank(b));
	});
	const page = $derived(rows.slice(0, limit));
	const rest = $derived(rows.length - page.length);

	/** What is on the page, of how many. */
	const shownText = $derived(
		(rows.length ? `${count(page.length)} of ` : '') +
			sitesText(rows.length) +
			(sort || !rows.length ? '' : ', best match first')
	);
	const dataFolder = () => new URL('.', new URL(asset('data/index.json'), location.href));
	const save = () => writeLink({ lock: target?.site.id ?? null, filter });

	function setFilter(next: Filter) {
		filter = next;
		limit = PAGE;
		save();
	}

	const readSiteSet = (): Set<number> | null => {
		const raw = hashParams().get('sites');
		if (!raw) return null;
		const ids = raw
			.split(',')
			.map(Number)
			.filter((id) => Number.isInteger(id) && id > 0);
		return ids.length > 0 ? new Set(ids) : null;
	};

	function clearSiteSet() {
		const params = hashParams();
		params.delete('sites');
		replaceHash(params);
		siteIds = null;
		limit = PAGE;
		announcement = 'Showing all sites.';
	}

	function clearBounds() {
		const params = hashParams();
		params.delete('bbox');
		replaceHash(params);
		bounds = null;
		limit = PAGE;
		announcement = 'Showing all sites in the filter.';
	}

	function setSort(column: Column) {
		chosenSort = { column, descending: sort?.column === column && !sort.descending };
		byRelevance = false;
		limit = PAGE;
	}

	async function showMore() {
		const next = rows[limit];
		limit += PAGE;
		await tick();
		// Reading goes on where it stopped, and the button may be gone.
		if (next) table?.rowOf(next)?.focus({ preventScroll: true });
	}

	/** Changes the page without moving the row under the pointer, though all rows change height. */
	async function holding(site: Site, change: () => void) {
		const top = table?.rowOf(site)?.getBoundingClientRect().top;
		change();
		await tick();
		const now = table?.rowOf(site)?.getBoundingClientRect().top;
		if (top !== undefined && now !== undefined && top > 0 && top < innerHeight) {
			scrollBy(0, now - top);
		}
	}

	const load = (site: Site) => {
		target = { site, facility: loadFacility(site, new URL('details/', dataFolder()).href) };
	};

	async function open(site: Site) {
		problem = null;
		if (!RecordPanel) {
			try {
				const { default: loaded } = await import('#lib/record/Record.svelte');
				RecordPanel = loaded;
			} catch {
				problem = {
					headline: 'Record did not load.',
					detail: 'Check the connection, then reload the page.'
				};
				return;
			}
		}
		await holding(site, () => load(site));
		save();
	}

	const focusRecord = () =>
		document.querySelector<HTMLElement>('.record [tabindex="-1"]')?.focus({ preventScroll: true });

	async function choose(site: Site) {
		await open(site);
		if (target?.site !== site) return;
		table?.rowOf(site)?.scrollIntoView({ block: 'nearest' });
		focusRecord();
	}

	async function close() {
		if (!target) return;
		const { site } = target;
		const focused = document.activeElement?.closest('.record') != null;
		await holding(site, () => {
			target = null;
		});
		save();
		if (!focused) return;
		const row = table?.rowOf(site);
		if (row) row.focus();
		else table?.focus();
	}

	async function followLink(known: Dataset) {
		const link = resolveLink(known, readLink());
		filter = link.filter;
		const params = hashParams();
		bounds = readBounds(params);
		camera = params.get('map');
		siteIds = readSiteSet();
		limit = PAGE;
		problem = link.problem;
		if (link.site && link.site !== target?.site) {
			await open(link.site);
			announcement = `Record open: ${siteTitle(link.site)}.`;
		} else if (!link.site) {
			await close();
		}
		save();
	}

	/** Starts its worker with the first query. */
	let search: SiteSearch | undefined;

	async function find(text: string) {
		if (!query.trim()) byRelevance = true;
		query = text;
		findFailed = false;
		if (!text.trim()) {
			found = null;
			limit = PAGE;
			return;
		}
		try {
			search ??= createSiteSearch(dataFolder().href);
			const ids = await search.sites(text);
			if (query !== text) return;
			found = new Map(ids.map((id, place) => [id, place]));
			limit = PAGE;
		} catch {
			if (query === text) findFailed = true;
		}
	}

	async function clear(change: () => void) {
		change();
		await tick();
		table?.focus();
	}

	onMount(() => {
		hasMap = hasWebGL2();
		let gone = false;
		const loading = loadDataset(asset('data/index.json'));
		loading.then(
			(known) => {
				if (gone) return;
				dataset = known;
				followLink(known);
			},
			() => {
				failed = true;
			}
		);
		const follow = () => {
			if (dataset) followLink(dataset);
		};
		addEventListener('hashchange', follow);
		return () => {
			gone = true;
			removeEventListener('hashchange', follow);
			search?.close();
		};
	});

	// Waits for a pause in typing.
	$effect(() => {
		if (!dataset) return;
		const label = COLUMNS.find(([column]) => column === sort?.column)?.[1].toLowerCase();
		const order = label
			? `sorted by ${label}, ${sort?.descending ? 'descending' : 'ascending'}`
			: 'best match first';
		const text = rows.length ? `${sitesText(rows.length)}, ${order}.` : 'No site matches.';
		const timer = setTimeout(() => {
			announcement = text;
		}, 600);
		return () => clearTimeout(timer);
	});

	function download(name: string, text: string, type: string) {
		const url = URL.createObjectURL(new Blob([text], { type }));
		const link = document.createElement('a');
		link.href = url;
		link.download = name;
		link.click();
		URL.revokeObjectURL(url);
	}

	async function copyView() {
		try {
			await navigator.clipboard.writeText(location.href);
			announcement = 'View link copied.';
		} catch {
			announcement = 'The browser refused to copy. Use the address bar.';
		}
	}

	const onKey = (event: KeyboardEvent) => {
		if (event.key !== 'Escape' || event.defaultPrevented) return;
		// There it closes a menu.
		if (event.target instanceof HTMLSelectElement) return;
		close();
	};
</script>

<Head
	title="List of the world's data centers · DCLASSIFIED"
	description="{count(
		data.meta.total
	)} data center sites and cloud regions as a list, built on public data. Sort by name, operator, city, country, status or how exactly the location is known."
	path={resolve('/list')}
/>

<svelte:window onkeydown={onKey} />

<div class={['page', target && 'selected', (dataset || failed) && 'ready']}>
	<header>
		<p class="wordmark">
			<!-- Without WebGL2 the map page leads right back here. -->
			{#if hasMap}
				<a href={resolve('/')}>DCLASSIFIED</a>
			{:else}
				DCLASSIFIED
			{/if}
		</p>
		<h1>Data center list</h1>
		<p class="totals">
			{count(data.meta.total)}
			sites, {count(data.meta.operators)} operators, {count(data.meta.countries)} countries. Updated
			<time datetime={data.meta.generated}>{data.meta.generated}</time>.
		</p>
	</header>
	<main>
		<div class="messages">
			<noscript>
				<Message
					headline="No list: JavaScript is off."
					detail="The list needs JavaScript. The counts on this page do not."
					tone="fault"
				/>
			</noscript>
			<div role="status">
				{#if !hasMap}
					<Message
						headline="No map: WebGL2 is missing."
						detail="This list has the same sites and records. For the map, turn on hardware acceleration or open this page in a current browser."
						tone="notice"
					/>
				{/if}
				{#if problem}
					<Message
						{...problem}
						tone="notice"
						actions={[{ label: 'Dismiss', run: () => clear(() => (problem = null)) }]}
					/>
				{/if}
			</div>
		</div>
		<div class="filters">
			<Filters
				meta={data.meta}
				sites={dataset?.sites ?? null}
				{filter}
				onfilter={setFilter}
				listHref={null}
			/>
		</div>
		<section class="list" aria-label="Sites">
			<div class="bar">
				{#if !failed}
					<label>
						<span class="label">Search</span>
						<input
							type="search"
							placeholder="Site, operator, city, country"
							autocomplete="off"
							autocapitalize="off"
							spellcheck="false"
							enterkeyhint="search"
							disabled={!dataset}
							bind:value={() => query, find}
							onkeydown={(event) => {
								if (event.key !== 'Escape' || !query) return;
								event.preventDefault();
								find('');
							}}
						>
					</label>
				{/if}
				{#if dataset}
					<p class="shown">{shownText}</p>
				{/if}
				{#if bounds}
					<p class="bounds">
						View bounds: {count(bounded.length)} of {count(filteredSites.length)} filtered sites.
						<button type="button" onclick={clearBounds}>Clear bounds</button>
					</p>
				{/if}
				{#if siteIds}
					<p class="cluster">
						Cluster selection: {count(rows.length)} of {count(siteIds.size)} sites.
						<button type="button" onclick={clearSiteSet}>Show all</button>
					</p>
				{/if}
				{#if dataset && rows.length}
					<div class="export">
						<button
							type="button"
							onclick={() =>
								download('dclassified-sites.csv', toCsv(rows), 'text/csv;charset=utf-8')}
						>
							Download CSV
						</button>
						<button
							type="button"
							onclick={() =>
								download(
									'dclassified-sites.geojson',
									JSON.stringify(toGeoJson(rows)),
									'application/geo+json'
								)}
						>
							Download GeoJSON
						</button>
						<button type="button" onclick={copyView}>Copy view link</button>
					</div>
				{/if}
				{#if hasMap}
					<a
						class="to-map"
						href={linkTo(resolve('/'), {
							lock: target?.site.id ?? null,
							filter,
							camera
						})}
						>Open on map</a
					>
				{/if}
			</div>
			<div role="status">
				{#if failed}
					<Message
						headline="Site list did not load."
						detail="Check the connection, then reload."
						tone="fault"
						actions={[{ label: 'Reload', run: () => location.reload() }]}
					/>
				{:else if !dataset}
					<p class="loading">Loading sites.</p>
					<p class="loading late">
						This takes longer than usual. Check the connection, then reload the page.
					</p>
				{:else if findFailed}
					<Message
						headline="Search did not load."
						detail="The list and its filter still work."
						tone="fault"
						actions={[{ label: 'Try again', run: () => find(query) }]}
					/>
				{:else if rows.length === 0}
					<Message
						headline="No site matches."
						detail={query && isFiltered(filter)
							? `“${query}” is searched within the filter.`
							: undefined}
						actions={[
							...(query ? [{ label: 'Clear search', run: () => clear(() => find('')) }] : []),
							...(bounds ? [{ label: 'Clear bounds', run: () => clear(clearBounds) }] : []),
							...(isFiltered(filter)
								? [{ label: 'Clear filter', run: () => clear(() => setFilter(NO_FILTER)) }]
								: [])
						]}
					/>
				{/if}
			</div>
			{#if rows.length}
				<SiteTable
					bind:this={table}
					sites={page}
					total={rows.length}
					{sort}
					selected={target?.site ?? null}
					onsort={setSort}
					onopen={choose}
				/>
				{#if rest > 0}
					<button type="button" class="more" onclick={showMore}>
						Show {Math.min(rest, PAGE)} more
					</button>
				{/if}
			{/if}
		</section>
		{#if RecordPanel && target}
			<div class="side">
				<RecordPanel
					site={target.site}
					facility={target.facility}
					orbiting={null}
					onorbit={() => {}}
					onrelease={close}
					onretry={() => {
						if (target) load(target.site);
						// The button goes away while the record loads.
						focusRecord();
					}}
				/>
			</div>
		{/if}
		<div class="unseen" aria-live="polite">{announcement}</div>
	</main>
	<Attribution version={data.version} />
</div>

<style>
	.page {
		/* The script keeps the place itself. Without this, new rows would push the old ones away. */
		overflow-anchor: none;
		display: grid;
		grid-template:
			'header' auto
			'messages' auto
			'filters' auto
			'list' 1fr
			'attribution' auto / minmax(0, 1fr);
		min-height: 100dvh;
	}

	/* Its children are placed on the grid of the page. */
	main {
		display: contents;
	}

	@media (scripting: enabled) {
		.page:not(.ready) > :global(footer) {
			visibility: hidden;
		}
	}

	header,
	.messages,
	.filters,
	.list {
		padding-inline: max(1rem, env(safe-area-inset-left)) max(1rem, env(safe-area-inset-right));
	}

	header {
		grid-area: header;
		padding-block: max(0.75rem, env(safe-area-inset-top)) 0.75rem;
	}

	.wordmark {
		font-size: 1.125rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		line-height: 1.4;
	}

	.wordmark a {
		display: inline-block;
		color: inherit;
		text-decoration: none;
	}

	.wordmark a:hover {
		color: var(--signal);
	}

	@media (pointer: coarse) {
		.wordmark a {
			margin-block: -0.625rem;
			padding-block: 0.625rem;
		}
	}

	h1 {
		margin-top: 0.25rem;
		font-weight: 700;
	}

	.totals {
		color: var(--muted);
	}

	time {
		white-space: nowrap;
	}

	.messages {
		grid-area: messages;
	}

	.messages :global(.message) {
		margin-bottom: 0.75rem;
	}

	.filters {
		grid-area: filters;
	}

	.list {
		grid-area: list;
		container-type: inline-size;
		--bar: 3.75rem;
	}

	/* What stays at the top or bottom must not cover a row that has focus. */
	.list :global(tbody button) {
		scroll-margin-block: 7.5rem 2rem;
	}

	.bar {
		position: sticky;
		top: 0;
		z-index: 2;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: 1rem;
		padding-top: 0.5rem;
		background: var(--ground);
	}

	label {
		display: flex;
		flex: 1 1 20rem;
		align-items: center;
		gap: 0.75rem;
	}

	.export {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-block: 0.375rem;
	}

	.export button {
		min-height: 2.75rem;
		padding: 0.25rem 0.75rem;
		border: 1px solid var(--line);
		background: transparent;
		color: var(--text);
		font: inherit;
		cursor: pointer;
	}

	.export button:hover {
		background: var(--signal);
		color: var(--ground);
	}

	input {
		flex: 1;
		min-width: 0;
		height: 2.75rem;
		padding-inline: 0.5rem;
		border: 1px solid var(--line);
		border-radius: 0;
		background: var(--panel);
		color: inherit;
		font: inherit;
		appearance: none;
		text-overflow: ellipsis;
	}

	input::placeholder {
		color: var(--muted);
		opacity: 1;
	}

	/* iOS zooms the page into a field with smaller text. */
	@media (pointer: coarse) {
		input {
			font-size: 1rem;
		}
	}

	.shown {
		padding-block: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.bounds,
	.cluster {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
		color: var(--muted);
		font-size: 0.75rem;
	}

	.bar :is(.bounds, .cluster) button {
		min-height: 2.75rem;
		padding-inline: 0.5rem;
		color: var(--signal);
		cursor: pointer;
	}

	:is(.bounds, .cluster) button:hover {
		color: var(--text);
	}

	:is(.bounds, .cluster) button:focus-visible {
		outline-offset: -2px;
	}

	.to-map {
		margin-left: auto;
		line-height: 2.75rem;
	}

	.list [role='status'] :global(.message) {
		margin-block: 0.75rem;
	}

	.loading {
		padding-block: 0.75rem;
		color: var(--muted);
	}

	/* Without script, because script may be what is missing. */
	.late {
		visibility: hidden;
		animation: late 1ms 15s forwards;
	}

	@keyframes late {
		to {
			visibility: visible;
		}
	}

	.more {
		width: 100%;
		min-height: 2.75rem;
		margin-block: 0.75rem;
		border: 1px solid var(--line);
		color: var(--signal);
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	/* A tapped button would stay lit. */
	@media (hover: hover) {
		.more:hover {
			background: var(--signal);
			color: var(--ground);
		}
	}

	.more:active {
		background: var(--text);
		color: var(--ground);
	}

	@container (min-width: 41rem) {
		.bar {
			height: var(--bar);
			padding-block: 0.5rem;
		}
	}

	/* Too short to spare the room. */
	@media (max-height: 26em) {
		.bar {
			position: static;
			height: auto;
		}

		.list {
			--bar: 0;
		}

		.list :global(tbody button) {
			scroll-margin-top: 3.5rem;
		}
	}

	@media (scripting: none) {
		.filters,
		.list {
			display: none;
		}
	}

	/* The record places itself in this area. */
	.side {
		position: fixed;
		inset: auto 0 0;
		z-index: 3;
		display: grid;
		grid-template-areas: 'record';
	}

	/* Over text, unlike over the map, nothing may show through. */
	.side :global(.record) {
		background: var(--panel);
	}

	@media not ((min-width: 60em) or ((min-width: 48em) and (max-height: 40em))) {
		/* Everything can be scrolled out from under the sheet. */
		.selected {
			padding-bottom: 60dvh;
		}

		.selected .list :global(:is(tbody button, .more)) {
			scroll-margin-bottom: 10rem;
		}

		.selected:has(:global(.record [aria-expanded='true'])) .list :global(:is(tbody button, .more)) {
			scroll-margin-bottom: calc(60dvh + 2rem);
		}
	}

	@media (min-width: 40em) {
		.page {
			grid-template:
				'header filters' auto
				'messages filters' 1fr
				'list list' auto
				'attribution attribution' auto / minmax(0, 1fr) 20rem;
			grid-template-rows: auto auto 1fr auto;
		}

		.filters {
			padding-block: 0.75rem;
			padding-left: 0;
		}

		.wordmark {
			font-size: 1.375rem;
			line-height: 1.3;
		}

		.page > :global(footer) {
			margin: 0.75rem max(1rem, env(safe-area-inset-right)) 0.75rem 1rem;
		}
	}

	@media (min-width: 60em), (min-width: 48em) and (max-height: 40em) {
		.side {
			position: sticky;
			inset: 0.75rem auto auto;
			grid-area: side;
			height: calc(100dvh - 1.5rem);
			margin-right: max(1rem, env(safe-area-inset-right));
		}

		.selected {
			grid-template:
				'header filters' auto
				'messages filters' auto
				'list side' 1fr
				'attribution attribution' auto / minmax(0, 1fr) 23rem;
		}
	}

	@media (min-width: 60em) {
		.page {
			grid-template:
				'header list' auto
				'messages list' auto
				'filters list' 1fr
				'attribution attribution' auto / 19rem minmax(0, 1fr);
			column-gap: 1rem;
			padding-inline: max(1rem, env(safe-area-inset-left)) max(1rem, env(safe-area-inset-right));
		}

		.selected {
			grid-template:
				'header list side' auto
				'messages list side' auto
				'filters list side' 1fr
				'attribution attribution attribution' auto / 19rem minmax(0, 1fr) 22rem;
		}

		header,
		.messages,
		.filters,
		.list {
			padding-inline: 0;
		}

		.filters {
			position: sticky;
			top: 0.75rem;
			align-self: start;
			padding-block: 0;
		}

		.filters > :global(*) {
			max-height: calc(100dvh - 1.5rem);
		}

		.side,
		.page > :global(footer) {
			margin-right: 0;
		}
	}
</style>
