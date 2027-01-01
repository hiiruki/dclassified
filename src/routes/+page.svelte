<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { loadFacility } from '#lib/data/details.ts';
	import { countryName } from '#lib/data/labels.ts';
	import type { Facility } from '#lib/data/schema.ts';
	import type { SearchResult } from '#lib/data/search.ts';
	import { type Dataset, loadDataset, type Site, siteTitle } from '#lib/data/sites.ts';
	import Attribution from '#lib/hud/Attribution.svelte';
	import { count, sitesText } from '#lib/hud/count.ts';
	import Filters from '#lib/hud/Filters.svelte';
	import MapControls from '#lib/hud/MapControls.svelte';
	import MapDisplay from '#lib/hud/MapDisplay.svelte';
	import Masthead from '#lib/hud/Masthead.svelte';
	import Readout from '#lib/hud/Readout.svelte';
	import Search from '#lib/hud/Search.svelte';
	import StatusLine, { type HudStatus, type Notice } from '#lib/hud/StatusLine.svelte';
	import Timeline from '#lib/hud/Timeline.svelte';
	import { hasWebGL2 } from '#lib/map/support.ts';
	import type { CoverageMetric, MeasureResult, SiteMap } from '#lib/map/types.ts';
	import type NearbyPanel from '#lib/record/NearbyPanel.svelte';
	import type Record from '#lib/record/Record.svelte';
	import type SiteList from '#lib/record/SiteList.svelte';
	import Head from '#lib/seo/Head.svelte';
	import {
		applyFilter,
		describeFilter,
		type Filter,
		isFiltered,
		NO_FILTER
	} from '#lib/state/filter.ts';
	import { hashParams, linkedFlat, writeFlat } from '#lib/state/hash.ts';
	import { linkTo, readLink, resolveLink, writeLink } from '#lib/state/link.ts';
	import { type LocationFailure, requestMyLocation } from '#lib/state/location.ts';
	import { Log } from '#lib/state/log.svelte.ts';
	import { type MeasureLine, measureLabel, readMeasure, writeMeasure } from '#lib/state/measure.ts';
	import {
		usePerformanceMode,
		usesPerformanceMode,
		usesSingleKeys
	} from '#lib/state/preferences.ts';
	import { TILES_URL } from '$app/env/public';
	import { goto } from '$app/navigation';
	import { asset, resolve } from '$app/paths';

	let { data } = $props();

	let status = $state<HudStatus>('starting');
	let map = $state.raw<SiteMap>();
	let container: HTMLElement | undefined;
	let search: Search;
	let readout: Readout;
	const log = new Log();

	let dataset = $state.raw<Dataset | null>(null);
	let filter = $state.raw<Filter>(NO_FILTER);
	/** The marked site. Never set together with `group`. */
	let target = $state.raw<{ site: Site; facility: Promise<Facility> } | null>(null);
	/** Sites published at one point, to choose from. */
	let group = $state.raw<Site[] | null>(null);
	/** The list the target was picked from. */
	let origin = $state.raw<Site[] | null>(null);
	let orbiting = $state(false);
	let flat = $state(false);
	let weighted = $state(false);
	let performance = $state(false);
	let located = $state(false);
	let locating = $state(false);
	let heatmap = $state(false);
	let capacity = $state(false);
	let coverage = $state<CoverageMetric | null>(null);
	let measuring = $state(false);
	let nearbyPoint = $state.raw<[number, number] | null>(null);
	let nearbyTitle = $state('Sites near you');
	let fps = $state<number | null>(null);
	let announcement = $state('');
	/** What became of a link that no longer leads where it did. */
	let notice = $state.raw<Notice | null>(null);
	/** Loaded with the map, after the first paint. */
	let panels = $state.raw<{
		Record: typeof Record;
		SiteList: typeof SiteList;
		NearbyPanel: typeof NearbyPanel;
	}>();
	const nearby = $derived(
		nearbyPoint && dataset ? { origin: nearbyPoint, sites: dataset.sites } : null
	);
	const shownSites = $derived(dataset ? applyFilter(dataset.sites, filter) : null);
	const capacityCoverage = $derived(
		shownSites
			? {
					known: shownSites.filter(({ capacityMw }) => capacityMw != null).length,
					total: shownSites.length
				}
			: null
	);

	const dataFolder = () => new URL('.', new URL(asset('data/index.json'), location.href));
	onMount(() => {
		flat = linkedFlat();
		performance = usesPerformanceMode();
		if (performance) map?.performance(true);
	});

	function setFlat(on: boolean) {
		flat = on;
		if (map) map.flat(on);
		else writeFlat(on);
		log.add('Flat map', on ? 'On' : 'Off');
		announcement = on ? 'Flat map.' : '3D globe.';
	}

	function setPerformance(on: boolean) {
		performance = on;
		fps = null;
		usePerformanceMode(on);
		map?.performance(on);
		log.add('Performance', on ? 'On' : 'Off');
	}
	const LOCATION_ERRORS: { [K in LocationFailure]: Notice } = {
		denied: {
			headline: 'Location permission denied.',
			detail: 'Allow location access in the browser settings, then try again.'
		},
		unavailable: {
			headline: 'Location unavailable.',
			detail: 'The browser could not find your position. Try again.'
		},
		timeout: {
			headline: 'Location timed out.',
			detail: 'The browser did not answer in time. Try again.'
		},
		unsupported: {
			headline: 'Location not available.',
			detail: 'This browser does not provide location.'
		}
	};
	const LOCATION_LOG: { [K in LocationFailure]: string } = {
		denied: 'Permission denied',
		unavailable: 'Unavailable',
		timeout: 'Timed out',
		unsupported: 'Not supported'
	};

	/** Asks for location only after a click, and keeps no position between visits. */
	async function toggleLocation() {
		if (located) {
			located = false;
			nearbyPoint = null;
			map?.clearLocation();
			log.add('Location', 'Hidden');
			announcement = 'My location hidden.';
			return;
		}
		if (locating || !map) return;
		locating = true;
		notice = null;
		announcement = 'Requesting location permission.';
		const result = await requestMyLocation();
		if (!result.ok) {
			locating = false;
			const message = LOCATION_ERRORS[result.reason];
			notice = message;
			log.add('Location', LOCATION_LOG[result.reason]);
			return;
		}
		locating = false;
		if (!map || !container?.isConnected) return;
		if (target || group) release();
		located = true;
		nearbyPoint = [result.lon, result.lat];
		nearbyTitle = 'Sites near you';
		map.locate({ lon: result.lon, lat: result.lat });
		log.add('Location', 'Shown');
		announcement = 'My location shown. Nearby sites are in the panel.';
		focusPanel();
	}

	function closeNearby() {
		nearbyPoint = null;
		announcement = 'Nearby sites closed.';
		focusMap();
	}

	function setWeight(on: boolean) {
		weighted = on;
		map?.weight(on);
		log.add('Cluster labels', on ? 'Known capacity (MW)' : 'Sites');
	}

	const COVERAGE_LOG: { [K in CoverageMetric]: string } = {
		capacity: 'Known capacity',
		pue: 'Known PUE',
		year: 'Known year built'
	};

	function setHeatmap(on: boolean) {
		heatmap = on;
		map?.heatmap(on);
		log.add('Heatmap', on ? 'On' : 'Off');
	}

	function setCapacity(on: boolean) {
		capacity = on;
		map?.capacity(on);
		log.add('Published capacity', on ? 'On' : 'Off');
	}

	function setCoverage(metric: CoverageMetric | null) {
		coverage = metric;
		map?.coverage(metric);
		log.add('Coverage', metric ? COVERAGE_LOG[metric] : 'Off');
	}

	function toggleMeasure() {
		if (measuring) {
			measuring = false;
			map?.measure(false);
			map?.setMeasure(null);
			writeMeasure(null);
			log.add('Measure', 'Cancelled');
			announcement = 'Measurement cancelled.';
			return;
		}
		measuring = true;
		map?.setMeasure(null);
		writeMeasure(null);
		map?.measure(true);
		log.add('Measure', 'Click two points');
		announcement = 'Measure straight-line distance. Click two points on the map.';
	}

	function handleMeasure(result: MeasureResult) {
		measuring = false;
		writeMeasure(result.points);
		const text = measureLabel(result);
		log.add('Measure', text);
		announcement = `${text}.`;
	}

	function restoreMeasure() {
		const line: MeasureLine | null = readMeasure(location.hash);
		measuring = false;
		map?.measure(false);
		map?.setMeasure(line);
	}

	const isLockable = ({ precision }: Site) => precision === 'building' || precision === 'address';
	const hasFocus = (selector: string) => document.activeElement?.closest(selector) != null;
	const focusMap = () => container?.querySelector('canvas')?.focus({ preventScroll: true });
	const save = () => writeLink({ lock: target?.site.id ?? null, filter });

	function choose(sites: Site[]) {
		const [site] = sites;
		if (!site) return;
		if (sites.length === 1) {
			select(site);
			return;
		}
		map?.release();
		target = null;
		save();
		group = sites;
		nearbyPoint = null;
		notice = null;
		announcement = `${sites.length} sites at this point.`;
		focusPanel();
	}

	function select(site: Site, options?: { stay?: boolean }) {
		map?.select(site, options);
		origin = null;
		notice = null;
		nearbyPoint = null;
		load(site);
		save();
		const action = isLockable(site) ? 'Locked' : 'Marked';
		log.add(action, siteTitle(site));
		announcement = `${action}: ${siteTitle(site)}.`;
		focusPanel();
	}

	function load(site: Site) {
		const facility = loadFacility(site, new URL('details/', dataFolder()).href);
		target = { site, facility };
		group = null;
		facility.then(
			({ footprint }) => {
				if (target?.site === site) map?.outline(footprint);
			},
			// The record itself says that it did not load.
			() => log.add('Source failed', `Records of ${countryName(site.country)}`)
		);
	}

	function pick(site: Site) {
		const list = group;
		select(site);
		origin = list;
	}

	function retry() {
		if (!target) return;
		load(target.site);
		// The button goes away while the record loads.
		focusPanel();
	}

	function release() {
		if (!target && !group && nearbyPoint === null) return;
		const focused = hasFocus('.record');
		map?.release();
		if (target) log.add('Released', siteTitle(target.site));
		target = null;
		group = null;
		nearbyPoint = null;
		save();
		announcement = 'Released.';
		// The panel takes its focus with it.
		if (focused) focusMap();
	}

	/** Opens the list for the current camera bounds, keeping the active filter. */
	function openVisible() {
		const bounds = map?.viewBounds();
		if (!bounds) return;
		goto(
			linkTo(resolve('/list'), {
				lock: target?.site.id ?? null,
				filter,
				bounds,
				camera: hashParams().get('map'),
				flat
			})
		);
	}

	/** Shows the sites that match, and leaves camera and selected site alone. */
	function setFilter(next: Filter) {
		showFilter(next);
		save();
	}

	/** Leaves the address alone. */
	function showFilter(next: Filter) {
		const changed = describeFilter(next) !== describeFilter(filter);
		filter = next;
		map?.radius(next.near);
		// Before the sites arrive, the link is what they start with.
		if (!dataset || !changed) return;
		// Their list may hold sites that are no longer shown.
		if (group) release();
		origin = null;
		const shown = applyFilter(dataset.sites, next);
		map?.show(shown);
		log.add('Filter', `${describeFilter(next)}: ${sitesText(shown.length)}`);
		announcement = `${sitesText(shown.length)} shown.`;
	}

	/** Shows exactly the sites the result was counted from, whatever the filter was before. */
	function openResult(result: SearchResult) {
		if (!dataset) return;
		const { sites } = dataset;
		if (result.kind === 'site') {
			const site = sites.find(({ id }) => id === result.id);
			if (site) select(site);
			// On a phone the record takes the place of the search button, which had the focus.
			focusPanel(true);
			return;
		}
		release();
		if (result.kind === 'coordinates') {
			setFilter(NO_FILTER);
			const label = `${result.lat}, ${result.lon}`;
			nearbyPoint = [result.lon, result.lat];
			nearbyTitle = `Sites near ${label}`;
			map?.goTo(result);
			log.add('Went to', label);
			announcement = `Went to ${label}. Nearby sites are in the panel.`;
			focusPanel(true);
			return;
		}
		if (result.kind === 'city') {
			setFilter(NO_FILTER);
			const { name, country } = result;
			const there = sites.filter((site) => site.city === name && site.country === country);
			map?.frame(there);
			const text = `${name}, ${countryName(country)}: ${sitesText(there.length)}`;
			log.add('Went to', text);
			announcement = `${text}.`;
			return;
		}
		const next =
			result.kind === 'operator'
				? { ...NO_FILTER, operator: result.name }
				: { ...NO_FILTER, country: result.code };
		setFilter(next);
		map?.frame(applyFilter(sites, next));
	}

	function dismiss() {
		notice = null;
		// The button goes away with it.
		focusMap();
	}

	/** Follows a choice made by keyboard. A mouse or a finger already is where it wants to be. */
	async function focusPanel(always = false) {
		if (!always && !document.activeElement?.matches(':focus-visible')) return;
		await tick();
		document.querySelector<HTMLElement>('.record [tabindex="-1"]')?.focus({ preventScroll: true });
	}

	/** Another address in the same tab: the map moves the camera, the rest follows here. */
	function followLink(known: Dataset, camera: boolean) {
		const link = readLink();
		const { filter: next, site, problem } = resolveLink(known, link);
		restoreMeasure();
		// Saving here would put the site selected until now back into the address.
		showFilter(next);
		if (site && site === target?.site) save();
		else if (site) select(site, { stay: camera });
		else if (target) release();
		else save();
		// From the list, which has no camera to share.
		if (!site && !camera && isFiltered(next)) map?.frame(applyFilter(known.sites, next));
		notice = problem;
		if (problem) log.add('Link', problem.headline);
	}

	/** Keeps what the map shows clear of the panels, also when the sheet opens or closes. */
	$effect(() => {
		if (!map || !container) return;
		const siteMap = map;
		const area = container;
		// Another panel to watch.
		const panel = (target || group || nearby) && document.querySelector('.record');
		const update = () => {
			const all = area.getBoundingClientRect();
			const record = panel?.getBoundingClientRect();
			const masthead = document.querySelector('header')?.getBoundingClientRect();
			// It stands above the sheet from 40em wide.
			const footer = document.querySelector('footer')?.getBoundingClientRect();
			// A bar across the top leaves nothing beside it.
			const narrow = masthead !== undefined && masthead.width > all.width / 2;
			const sheet = record ? record.left - all.left < all.width / 3 : narrow;
			const bottom = Math.min(record?.top ?? all.bottom, footer?.top ?? all.bottom);
			siteMap.inset({
				top: sheet ? (masthead?.bottom ?? all.top) - all.top : 0,
				right: sheet || !record ? 0 : all.right - record.left,
				bottom: sheet ? all.bottom - bottom : 0,
				left: sheet ? 0 : (masthead?.right ?? all.left) - all.left
			});
		};
		const observer = new ResizeObserver(update);
		observer.observe(area);
		if (panel) observer.observe(panel);
		return () => observer.disconnect();
	});

	const isTyping = ({ target: element }: Event) =>
		element instanceof Element &&
		element.closest('input:not([type="checkbox"]), textarea, select, [contenteditable]') !== null;

	const onKey = (event: KeyboardEvent) => {
		// An open dialog keeps its keys to itself.
		if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
		const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
		const single = !event.ctrlKey && !event.metaKey && !event.altKey;
		if (event.key === 'Escape') {
			// There it closes a menu.
			if (!isTyping(event)) release();
		} else if (
			(command && event.key.toLowerCase() === 'k') ||
			(single && event.key === '/' && !isTyping(event) && usesSingleKeys())
		) {
			event.preventDefault();
			search.open();
		}
	};

	/** What the log says when the map changes its state. */
	const STATUS_LOG: Partial<{ [status in HudStatus]: [action: string, detail: string] }> = {
		live: ['Source loaded', 'Map tiles, OpenFreeMap'],
		'no-tiles': ['Source failed', 'Map tiles, OpenFreeMap'],
		'no-sites': ['Source failed', 'Site index'],
		lost: ['Interrupted', 'Map']
	};

	const mountMap = (element: HTMLElement) => {
		let gone = false;
		container = element;
		let onHash: ((event: HashChangeEvent) => void) | undefined;

		/** The list says why it is shown instead. */
		const openList = () => goto(resolve('/list') + location.hash, { replaceState: true });

		async function start() {
			if (gone) return;
			if (!hasWebGL2()) {
				status = 'no-webgl';
				element.dataset.status = status;
				openList();
				return;
			}
			const loading = loadDataset(asset('data/index.json'));
			// The map reports this failure. If the map never arrives, nobody else may handle it.
			loading.catch(() => {});
			try {
				const [{ createSiteMap, hasLinkedCamera }, record, list, nearbyPanel] = await Promise.all([
					import('#lib/map/index.ts'),
					import('#lib/record/Record.svelte'),
					import('#lib/record/SiteList.svelte'),
					import('#lib/record/NearbyPanel.svelte')
				]);
				if (gone) return;
				panels = {
					Record: record.default,
					SiteList: list.default,
					NearbyPanel: nearbyPanel.default
				};
				// The map writes its camera to the address, so ask before it does.
				let camera = hasLinkedCamera();
				const loaded = loading.then((known) => {
					if (gone) return known;
					filter = resolveLink(known, readLink()).filter;
					dataset = known;
					log.add('Source loaded', `Site index: ${sitesText(known.sites.length)}`);
					return known;
				});
				map = createSiteMap({
					container: element,
					tilesUrl: TILES_URL,
					assetsUrl: new URL('.', new URL(asset('map/coastline.json'), location.href)).href,
					sites: loaded.then(({ sites }) => applyFilter(sites, filter)),
					reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
					performance,
					onStatus: (next) => {
						status = next;
						if (next === 'no-webgl') openList();
						const entry = STATUS_LOG[next];
						if (entry) log.add(...entry);
					},
					onChoose: choose,
					onMeasure: handleMeasure,
					onOrbit: (on) => {
						orbiting = on;
					},
					onFlat: (on) => {
						flat = on;
					},
					onFps: (value) => {
						if (performance) fps = value;
					},
					onView: (view) => readout.update(view)
				});
				if (weighted) map.weight(true);
				if (heatmap) map.heatmap(true);
				if (capacity) map.capacity(true);
				if (coverage) map.coverage(coverage);
				/** Of several addresses while the sites load, the last one counts. */
				const follow = () =>
					loaded.then(
						(known) => {
							if (!gone) followLink(known, camera);
						},
						() => {}
					);
				onHash = ({ newURL }) => {
					// The address of now can have a camera that the map wrote before this event came.
					camera = hasLinkedCamera(new URL(newURL).hash);
					follow();
				};
				addEventListener('hashchange', onHash);
				follow();
			} catch (error) {
				console.error(error);
				if (!gone) status = 'failed';
			}
		}

		// A task queued from an animation frame runs after that frame is painted.
		const frame = requestAnimationFrame(() => setTimeout(start));

		return () => {
			gone = true;
			cancelAnimationFrame(frame);
			if (onHash) removeEventListener('hashchange', onHash);
			map?.destroy();
		};
	};
</script>

<Head
	title="DCLASSIFIED: map of the world's data centers"
	description="The cloud has an address. A map of {count(
		data.meta.total
	)} data center sites and cloud regions, built on public data. Every site says how exactly its location is known."
	path={resolve('/')}
/>

<svelte:window onkeydown={onKey} />

<div class={['screen', (target || group || nearby) && 'selected']}>
	<Masthead meta={data.meta} />
	<main>
		<Search
			bind:this={search}
			{dataFolder}
			sites={dataset?.sites ?? null}
			failed={status === 'no-sites' || status === 'failed'}
			filtered={isFiltered(filter)}
			onpick={openResult}
		/>
		<!-- MapLibre labels its canvas as the map region. -->
		<div class="map" {@attach mountMap}></div>
		{#if panels && target}
			<panels.Record
				site={target.site}
				facility={target.facility}
				orbiting={isLockable(target.site) && status !== 'no-webgl' && !flat ? orbiting : null}
				onorbit={(on: boolean) => map?.orbit(on)}
				onrelease={release}
				onretry={retry}
				link={() => {
					map?.saveLink();
					return location.href;
				}}
				back={origin && { count: origin.length, onback: () => origin && choose(origin) }}
			/>
		{:else if panels && group}
			<panels.SiteList sites={group} onpick={pick} onclose={release} />
		{:else if panels && nearby}
			<panels.NearbyPanel
				origin={nearby.origin}
				sites={nearby.sites}
				heading={nearbyTitle}
				onpick={select}
				onclose={closeNearby}
			/>
		{/if}
		<div class="unseen" aria-live="polite">{announcement}</div>
		<StatusLine {status} {notice} ondismiss={dismiss} />
		<Filters
			meta={data.meta}
			sites={dataset?.sites ?? null}
			{filter}
			onfilter={setFilter}
			listHref={linkTo(resolve('/list'), { lock: target?.site.id ?? null, filter })}
		/>
		<Timeline sites={dataset?.sites ?? null} {filter} onfilter={setFilter} />
		<Readout bind:this={readout} entries={log.entries} {performance} {fps} />
		{#if status !== 'no-webgl' && status !== 'failed'}
			<div class="corner">
				<MapDisplay
					{flat}
					onflat={setFlat}
					{weighted}
					onweight={setWeight}
					{heatmap}
					onheatmap={setHeatmap}
					{capacity}
					oncapacity={setCapacity}
					{capacityCoverage}
					{coverage}
					oncoverage={setCoverage}
				/>
				<MapControls
					map={status === 'lost' ? undefined : map}
					{located}
					{locating}
					{measuring}
					{performance}
					onvisible={openVisible}
					onlocate={toggleLocation}
					onmeasure={toggleMeasure}
					onperformance={setPerformance}
				/>
			</div>
		{/if}
	</main>
	<Attribution version={data.version} />
</div>

<style>
	.screen {
		display: grid;
		grid-template:
			'masthead masthead' auto
			'search search' auto
			'status status' auto
			'. controls' minmax(9rem, 1fr)
			'timeline timeline' auto
			'filter readout' auto
			'record record' auto
			'attribution attribution' auto / minmax(0, 1fr) auto;
		position: relative;
		isolation: isolate;
		height: 100dvh;
	}

	/* Its children are placed on the grid of the screen. */
	main {
		display: contents;
	}

	/* Under every instrument. */
	.map {
		position: absolute;
		inset: 0;
		z-index: -1;
	}

	/* The canvas fills the screen, so an outer ring would be cut off. */
	.map :global(:focus-visible) {
		outline-offset: -2px;
	}

	.corner {
		grid-area: controls;
		align-self: end;
		justify-self: end;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.5rem;
		min-width: 0;
	}

	.corner :global(.controls) {
		grid-area: auto;
		align-self: auto;
		margin: 0;
	}

	@media (max-height: 26em) {
		.corner {
			flex-direction: row;
			align-items: flex-end;
		}
	}

	.screen :global(.search) {
		grid-area: search;
		min-height: 2.75rem;
		border-width: 0 0 1px;
	}

	.screen :global(.filter) {
		grid-area: filter;
		align-self: end;
		margin: 0 0.5rem 0.5rem;
	}

	.screen :global(.readout) {
		grid-area: readout;
		place-self: end;
		margin: 0 0.5rem 0.5rem 0;
	}

	@media (scripting: none) {
		.screen :global(.search) {
			display: none;
		}
	}

	@media (max-height: 26em) {
		.screen :global(.timeline) {
			display: none;
		}

		.screen {
			grid-template:
				'masthead masthead masthead' auto
				'search controls controls' auto
				'status status status' auto
				'. . .' 1fr
				'timeline timeline timeline' auto
				'filter filter readout' auto
				'record record record' auto
				'attribution attribution attribution' auto / minmax(0, 1fr) auto auto;
		}
	}

	@media (max-width: 39.99em) {
		/* Open, it takes the width and what height it needs. What it covers must not take focus. */
		.screen:has(:global(.filter > details[open])) {
			:global(.filter) {
				grid-area: 4 / 1 / 6 / -1;
				z-index: 1;
				max-height: calc(100% - 1rem);
			}

			:global(:is(.controls, .readout, .timeline)) {
				visibility: hidden;
			}
		}

		.screen:has(:global(.readout.open)) :global(.controls) {
			visibility: hidden;
		}
	}

	/* Too short to share: the open filter covers everything but the attribution. */
	@media (max-width: 39.99em) and (max-height: 26em) {
		.screen:has(:global(.filter > details[open])) {
			:global(.filter) {
				grid-area: 1 / 1 / -2 / -1;
				align-self: stretch;
				max-height: none;
				margin: 0;
				background: var(--panel);
			}

			:global(:is(.search, [role='status'] .message)) {
				visibility: hidden;
			}
		}
	}

	/* The sheet needs the room, and says in words what the key explains. */
	@media (max-width: 47.99em), (max-width: 59.99em) and (min-height: 40.01em) {
		.selected :global(:is(.filter, .readout, .timeline)) {
			display: none;
		}

		.selected :global(footer) {
			grid-column: 1 / -1;
		}
	}

	@media (max-width: 39.99em) {
		.selected :global(.search) {
			display: none;
		}
	}

	/* Hardly any room at all, as at 400% zoom. The heading of the page stays readable to machines. */
	@media (max-width: 47.99em) and (max-height: 26em) {
		.selected :global(:is(.controls, .search)) {
			display: none;
		}

		.selected :global(header) {
			position: absolute;
			overflow: hidden;
			width: 1px;
			height: 1px;
			padding: 0;
			clip-path: inset(50%);
		}
	}

	@media (min-width: 40em) {
		.screen {
			grid-template:
				'masthead . .' auto
				'search . .' auto
				'status . .' auto
				'filter readout controls' minmax(3.75rem, 1fr)
				'filter timeline attribution' auto
				'record record record' auto / 19rem minmax(0, 1fr) auto;
			padding: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right))
				max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
		}

		.screen :global(.search) {
			margin-top: 0.5rem;
			border-width: 1px;
		}

		.screen :global(.filter) {
			max-height: calc(100% - 0.5rem);
			margin: 0.5rem 0 0;
		}

		.screen :global(.readout) {
			margin: 0 0.5rem 0.5rem;
		}
	}

	@media (min-width: 60em), (min-width: 48em) and (max-height: 40em) {
		.screen {
			grid-template:
				'masthead timeline timeline record' auto
				'search . . record' auto
				'status . . record' auto
				'filter . . record' minmax(3.75rem, 1fr)
				'filter . . corner' auto
				'filter readout readout readout' auto
				'filter attribution attribution attribution' auto / 19rem minmax(0, 1fr) 5rem 22rem;
		}

		/* The timeline is a compact top-center control; it opens only when asked. */
		.screen :global(.timeline) {
			align-self: start;
			justify-self: center;
			margin: 0;
		}

		.screen :global(.readout) {
			justify-self: start;
		}

		/* Map tools stay at the bottom-right corner, clear of the record panel. */
		.corner {
			grid-area: corner;
			align-self: end;
			justify-self: end;
			flex-direction: column;
			align-items: flex-end;
			width: max-content;
			max-width: 100%;
		}
	}

	/* From 90em the readout sits on the bottom line between the filter and the attribution. */
	@media (min-width: 90em) and (min-height: 40.01em) {
		.screen {
			grid-template:
				'masthead timeline timeline record' auto
				'search . . record' auto
				'status . . record' auto
				'filter . . record' minmax(3.75rem, 1fr)
				'filter . . corner' auto
				'filter readout attribution attribution' auto / 19rem minmax(0, 1fr) 5rem 22rem;
		}

		.screen :global(.readout) {
			margin-bottom: 0;
		}
	}

	/* Short wide screens: keep the timeline hidden and the map tools as a compact corner row. */
	@media (min-width: 48em) and (max-height: 26em) {
		.screen {
			padding: max(0.5rem, env(safe-area-inset-top)) max(0.5rem, env(safe-area-inset-right))
				max(0.5rem, env(safe-area-inset-bottom)) max(0.5rem, env(safe-area-inset-left));
			grid-template:
				'masthead . record' auto
				'search . record' auto
				'status . record' auto
				'filter . record' minmax(3.75rem, 1fr)
				'filter readout record' auto
				'filter . corner' auto
				'filter attribution attribution' auto / 19rem minmax(0, 1fr) 22rem;
		}

		.screen :global(.timeline) {
			display: none;
		}

		.corner {
			flex-direction: row;
			align-items: flex-end;
			gap: 0.25rem;
		}
	}
</style>
