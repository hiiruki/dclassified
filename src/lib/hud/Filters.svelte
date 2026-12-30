<script lang="ts">
	import { onMount } from 'svelte';
	import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Meta, PRECISIONS, type Precision, STATUSES } from '#lib/data/schema.ts';
	import type { Site } from '#lib/data/sites.ts';
	import {
		applyFilter,
		choices,
		describeFilter,
		FILTER_PRESETS,
		type Filter,
		isFiltered,
		NO_FILTER
	} from '#lib/state/filter.ts';
	import { count } from './count.ts';
	import Glyph from './Glyph.svelte';

	interface Props {
		meta: Meta;
		/** All sites, filtered or not. Null until they loaded. */
		sites: Site[] | null;
		filter: Filter;
		onfilter(filter: Filter): void;
		/** Where the same sites are a list. Null on that page. */
		listHref: string | null;
	}
	let { meta, sites, filter, onfilter, listHref }: Props = $props();

	const PRECISION_NOTE: Record<Precision, string> = {
		building: 'Exact building',
		address: 'Exact site',
		city: 'Building unknown',
		country: 'City unknown'
	};

	const filtered = $derived(isFiltered(filter));
	const advanced = $derived(
		filter.minCapacity !== null ||
			filter.maxPue !== null ||
			filter.built !== null ||
			filter.tier !== null ||
			filter.security
	);
	const total = $derived(sites?.length ?? meta.total);
	const shown = $derived(sites && filtered ? applyFilter(sites, filter).length : null);
	const counts = $derived(sites && choices(sites, filter));

	const precisions = $derived(PRECISIONS.filter((value) => meta.precision[value] > 0));
	const statuses = $derived(STATUSES.filter((value) => meta.status[value] > 0));

	const { compare } = new Intl.Collator('en', { numeric: true });
	/** About 1,000 options, so only while someone can see them. The chosen one always stays. */
	function options(
		found: Map<string, number> | undefined,
		chosen: string | null,
		label = (value: string) => value
	) {
		const values = new Map(open ? found : []);
		if (chosen !== null) values.set(chosen, found?.get(chosen) ?? 0);
		return [...values]
			.map(([value, sites]) => ({ value, label: label(value), sites }))
			.sort((a, b) => compare(a.label, b.label));
	}
	const operators = $derived(options(counts?.operator, filter.operator));
	const countries = $derived(options(counts?.country, filter.country, countryName));
	const CAPACITIES = [1, 5, 10, 50, 100, 500] as const;
	const PUES = [1.2, 1.4, 1.6, 2] as const;
	const years = $derived(
		[
			...new Set([
				...(counts?.built.keys() ?? []),
				...(filter.built === null ? [] : [filter.built])
			])
		].sort((a, b) => b - a)
	);
	const tiers = $derived(
		[...new Set([...(counts?.tier.keys() ?? []), ...(filter.tier ? [filter.tier] : [])])].sort(
			(a, b) => (counts?.tier.get(b) ?? 0) - (counts?.tier.get(a) ?? 0) || compare(a, b)
		)
	);

	/** In the order of `known`, so the same filter always has the same address. */
	const toggled = <T>(known: readonly T[], chosen: readonly T[], value: T) =>
		known.filter((other) => chosen.includes(other) !== (other === value));

	// Open in the HTML so the key reads without JavaScript. Small screens start closed; the
	// matching CSS rule below hides the content there until this has run.
	let open = $state(true);
	let ready = $state(false);
	onMount(() => {
		open = matchMedia('(min-width: 64em) and (min-height: 50em)').matches;
		ready = true;
	});

	let summary: HTMLElement;
	function clear() {
		onfilter(NO_FILTER);
		// The button goes away.
		summary.focus();
	}
</script>

<section class={['filter panel', ready && 'ready']} aria-label="Filter">
	<details bind:open>
		<summary bind:this={summary}>
			<div class="state">
				<h2 class={['label', filtered && 'on']}>{filtered ? 'Filtered' : 'Filter'}</h2>
				<span class="result">
					{#if shown !== null}
						{count(shown)} of
					{/if}
					{count(total)} sites
				</span>
				{#if filtered && !open}
					<span class="chosen">{describeFilter(filter)}</span>
				{/if}
			</div>
			<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 8 4-4 4 4" /></svg>
		</summary>
		<div class="content">
			{#if shown === 0}
				<p class="none">No site matches all of this. Undo a choice or clear the filter.</p>
			{/if}
			{#if filter.near}
				<fieldset class="radius">
					<legend>Radius</legend>
					<p class="note">
						Within {filter.near.km} km straight-line of {filter.near.lat}, {filter.near.lon}.
						<button type="button" onclick={() => onfilter({ ...filter, near: null })}>
							Remove radius
						</button>
					</p>
				</fieldset>
			{/if}
			<div class="actions">
				{#if listHref !== null}
					<a href={listHref}>Open as list</a>
				{/if}
				{#if filtered}
					<button type="button" onclick={clear}>Clear</button>
				{:else}
					<span class="note">None checked: all shown.</span>
				{/if}
			</div>
			<fieldset class="presets" disabled={!sites}>
				<legend class="unseen">Quick filters</legend>
				{#each FILTER_PRESETS as preset (preset.label)}
					<button type="button" onclick={() => onfilter(preset.filter)}>
						{preset.label}
					</button>
				{/each}
			</fieldset>
			<fieldset disabled={!sites}>
				<legend>Shape: location precision</legend>
				{#each precisions as precision (precision)}
					<label class="row">
						<input
							type="checkbox"
							checked={filter.precision.includes(precision)}
							onchange={() =>
								onfilter({
									...filter,
									precision: toggled(PRECISIONS, filter.precision, precision)
								})}
						>
						<Glyph {precision} status="operating" />
						<span class="label name">{PRECISION_LABEL[precision]}</span>
						<span class="note">{PRECISION_NOTE[precision]}</span>
						<span class="count">
							{count(counts ? (counts.precision.get(precision) ?? 0) : meta.precision[precision])}
						</span>
					</label>
				{/each}
			</fieldset>
			<fieldset disabled={!sites}>
				<legend>Fill: status</legend>
				{#each statuses as status (status)}
					<label class="row">
						<input
							type="checkbox"
							checked={filter.status.includes(status)}
							onchange={() =>
								onfilter({ ...filter, status: toggled(STATUSES, filter.status, status) })}
						>
						<Glyph precision="address" {status} />
						<span class="label">{STATUS_LABEL[status]}</span>
						<span class="count">
							{count(counts ? (counts.status.get(status) ?? 0) : meta.status[status])}
						</span>
					</label>
				{/each}
			</fieldset>
			<fieldset class="selects" disabled={!sites}>
				<legend class="unseen">Operator and country</legend>
				<label>
					<span class="label">Operator</span>
					<select
						value={filter.operator ?? ''}
						onchange={({ currentTarget }) =>
							onfilter({ ...filter, operator: currentTarget.value || null })}
					>
						<option value="">Any operator</option>
						{#each operators as { value, label, sites } (value)}
							<option {value}>{label} ({count(sites)})</option>
						{/each}
					</select>
				</label>
				<label>
					<span class="label">Country</span>
					<select
						value={filter.country ?? ''}
						onchange={({ currentTarget }) =>
							onfilter({ ...filter, country: currentTarget.value || null })}
					>
						<option value="">Any country</option>
						{#each countries as { value, label, sites } (value)}
							<option {value}>{label} ({count(sites)})</option>
						{/each}
					</select>
				</label>
			</fieldset>
			<details class="extra" open={advanced}>
				<summary>
					<span>Facts: capacity, PUE and year</span>
					<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 8 4-4 4 4" /></svg>
				</summary>
				<fieldset class="selects" disabled={!sites}>
					<legend class="unseen">Facts: capacity, PUE and year</legend>
					<label>
						<span class="label">Capacity</span>
						<select
							value={filter.minCapacity === null ? '' : String(filter.minCapacity)}
							onchange={({ currentTarget }) =>
								onfilter({
									...filter,
									minCapacity: currentTarget.value ? Number(currentTarget.value) : null
								})}
						>
							<option value="">Any capacity</option>
							{#each CAPACITIES as mw (mw)}
								<option value={String(mw)}>{mw}+ MW</option>
							{/each}
						</select>
					</label>
					<label>
						<span class="label">PUE up to</span>
						<select
							value={filter.maxPue === null ? '' : String(filter.maxPue)}
							onchange={({ currentTarget }) =>
								onfilter({
									...filter,
									maxPue: currentTarget.value ? Number(currentTarget.value) : null
								})}
						>
							<option value="">Any PUE</option>
							{#each PUES as pue (pue)}
								<option value={String(pue)}>PUE ≤ {pue}</option>
							{/each}
						</select>
					</label>
					<label>
						<span class="label">Built by</span>
						<select
							value={filter.built === null ? '' : String(filter.built)}
							onchange={({ currentTarget }) =>
								onfilter({
									...filter,
									built: currentTarget.value ? Number(currentTarget.value) : null
								})}
						>
							<option value="">Any year</option>
							{#each years as year (year)}
								<option value={String(year)}>{year} ({count(counts?.built.get(year) ?? 0)})</option>
							{/each}
						</select>
					</label>
					<label>
						<span class="label">Tier</span>
						<select
							value={filter.tier ?? ''}
							onchange={({ currentTarget }) =>
								onfilter({ ...filter, tier: currentTarget.value || null })}
						>
							<option value="">Any tier</option>
							{#each tiers as tier (tier)}
								<option value={tier}>{tier} ({count(counts?.tier.get(tier) ?? 0)})</option>
							{/each}
						</select>
					</label>
					<label class="row">
						<input
							type="checkbox"
							checked={filter.security}
							onchange={({ currentTarget }) =>
								onfilter({ ...filter, security: currentTarget.checked })}
						>
						<span class="label">Has security details</span>
					</label>
				</fieldset>
			</details>
			{#if listHref !== null}
				<details class="legend">
					<summary>
						<span>Legend: sites grouped</span>
						<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 8 4-4 4 4" /></svg>
					</summary>
					<h3>Number: sites grouped</h3>
					<ul>
						<li>
							<svg
								viewBox="-13 -13 26 26"
								class="operating"
								role="img"
								aria-label="Disc with a number"
							>
								<circle class="solid" r="9.5" />
								<text class="on-core" y="4">N</text>
							</svg>
							Close together. Zoom in to split.
						</li>
						<li>
							<svg
								viewBox="-13 -13 26 26"
								class="operating"
								role="img"
								aria-label="Square or disc with a number and a ring"
							>
								<!-- An odd width: half a pixel aside keeps its edges sharp. -->
								<g transform="translate(0.5 0.5)">
									<rect class="solid" x="-9.5" y="-9.5" width="19" height="19" />
									<rect x="-12" y="-12" width="24" height="24" />
								</g>
								<text class="on-core" y="4">N</text>
							</svg>
							At one address or building.
						</li>
						{#if meta.precision.city + meta.precision.country > 0}
							<li>
								<svg
									viewBox="-13 -13 26 26"
									class="operating"
									role="img"
									aria-label="Dashed circle with a number"
								>
									<circle class="dashed" r="12.25" pathLength="8" />
									<text y="4">N</text>
								</svg>
								At one city or country point.
							</li>
						{/if}
					</ul>
					<p class="note">Lime: selected. Dashed: area only.</p>
				</details>
			{/if}
		</div>
	</details>
</section>

<style>
	section {
		/* Holds the `unseen` texts, which are absolute. */
		position: relative;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	/* Stays in reach while a short screen scrolls the content. */
	section > details > summary {
		position: sticky;
		top: 0;
		z-index: 1;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding-inline: 0.75rem;
		background: var(--panel);
		cursor: pointer;
		list-style: none;
	}

	section > details > summary::-webkit-details-marker,
	.content > details > summary::-webkit-details-marker {
		display: none;
	}

	section > details > summary:hover,
	.content > details > summary:hover {
		color: var(--signal);
	}

	/* biome-ignore lint/style/noDescendingSpecificity: nested disclosures share the summary style */
	section > details > summary:focus-visible,
	.content > details > summary:focus-visible {
		outline-offset: -2px;
	}

	section > details > summary svg {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		transition: rotate 150ms;
	}

	/* Only the largest glyph fills the box, so rows may overlap it a little. */
	.content svg {
		flex: none;
		width: 1.625rem;
		height: 1.625rem;
		margin-block: -0.125rem;
		fill: none;
		stroke: currentColor;
	}

	.content > details {
		margin-bottom: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	/* biome-ignore lint/style/noDescendingSpecificity: nested disclosure summary */
	.content > details > summary {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 2.75rem;
		cursor: pointer;
		list-style: none;
	}

	.content > details > summary svg {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		margin-block: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		transition: rotate 150ms;
	}

	section > details[open] > summary svg,
	.content > details[open] > summary svg {
		rotate: 180deg;
	}

	.content > details > .selects {
		margin-top: 0.25rem;
	}

	h2 {
		font-weight: 700;
	}

	.on {
		padding-inline: 0.25rem;
		background: var(--signal);
		color: var(--ground);
	}

	/*
	 * Two lines fit the height of the button. A third is cut off: on the narrowest screens label and
	 * count take both, and what is chosen has no room.
	 */
	.state {
		display: flex;
		flex: 1;
		flex-wrap: wrap;
		align-content: start;
		align-items: baseline;
		overflow: hidden;
		min-width: 0;
		max-height: 2.5rem;
		justify-content: space-between;
		column-gap: 0.5rem;
		line-height: 1.25rem;
	}

	.result {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.on + .result {
		font-weight: 700;
	}

	.chosen {
		flex: 0 0 100%;
		overflow: hidden;
		font-size: 0.75rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.content {
		padding: 0 0.75rem 0.75rem;
	}

	.none {
		padding-bottom: 0.5rem;
		color: var(--notice);
	}

	.actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		min-height: 1.5rem;
		margin-bottom: 0.5rem;
	}

	.actions > :is(a, button) {
		color: var(--signal);
		line-height: 1.5rem;
		text-decoration: underline;
		cursor: pointer;
	}

	.actions > :is(a, button):hover {
		color: var(--text);
	}

	.radius button {
		color: var(--signal);
		text-decoration: underline;
		cursor: pointer;
	}

	.radius button:where(:hover) {
		color: var(--text);
	}

	.presets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin-bottom: 0.75rem;
	}

	.presets button {
		min-height: 2rem;
		padding-inline: 0.5rem;
		border: 1px solid var(--line);
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.75rem;
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	.presets button:hover {
		background: var(--signal);
		color: var(--ground);
	}

	.presets button:focus-visible {
		outline-offset: -2px;
	}

	.presets button:disabled {
		color: var(--line);
		cursor: default;
	}

	@media (pointer: coarse) {
		.presets button {
			min-height: 2.75rem;
		}
	}

	fieldset {
		min-width: 0;
		margin-bottom: 0.75rem;
		border: 0;
	}

	/* Whole pixels keep the glyphs below sharp. */
	legend,
	h3 {
		margin-bottom: 0.25rem;
		font-weight: 700;
		line-height: 1.25rem;
	}

	li,
	.row {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-height: 1.625rem;
	}

	.row,
	select {
		cursor: pointer;
	}

	/* A tapped row would stay lit. */
	@media (hover: hover) {
		.row:hover {
			color: var(--signal);
		}
	}

	:disabled :is(.row, select) {
		cursor: default;
	}

	/* Lines the notes up. */
	.name {
		min-width: 4rem;
	}

	input {
		flex: none;
		width: 0.875rem;
		height: 0.875rem;
	}

	/* biome-ignore lint/style/noDescendingSpecificity: nested details margin rule above */
	.selects {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.375rem;
	}

	.selects label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.selects .label {
		flex: none;
		width: 4.5rem;
	}

	select {
		flex: 1;
		min-width: 0;
		height: 1.75rem;
		border: 1px solid var(--line);
		border-radius: 0;
		background: var(--ground);
		color: var(--text);
		font: inherit;
		text-overflow: ellipsis;
	}

	ul {
		margin-bottom: 0.25rem;
	}

	li,
	.note {
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1rem;
	}

	.radius .note {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}

	text {
		fill: currentColor;
		stroke: none;
		font-size: 12px;
		font-weight: 700;
		text-anchor: middle;
	}

	.on-core {
		fill: var(--ground);
	}

	.solid {
		fill: currentColor;
		stroke: none;
	}

	.dashed {
		stroke-width: 1.5;
		stroke-dasharray: 0.62 0.38;
	}

	.operating {
		color: var(--site);
	}

	.count {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
	}

	@media (pointer: coarse) {
		.row {
			min-height: 2.75rem;
		}

		.actions {
			min-height: 2.75rem;
		}

		.actions > :is(a, button) {
			line-height: 2.75rem;
		}

		/* Safari zooms into a control with smaller text. */
		select {
			height: 2.75rem;
			font-size: 1rem;
		}
	}

	/* Without script this is the plain key. */
	@media (scripting: none) {
		input,
		.actions,
		.selects {
			display: none;
		}

		.row {
			cursor: default;
		}
	}

	/* Same query as in `onMount`, inverted. */
	@media (scripting: enabled) and ((max-width: 63.99em) or (max-height: 49.99em)) {
		section:not(.ready) .content {
			display: none;
		}
	}
</style>
