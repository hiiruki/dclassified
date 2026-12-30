<script lang="ts">
	import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Logo, loadLogos } from '#lib/data/logos.ts';
	import type { Logos } from '#lib/data/schema.ts';
	import type { SearchResult, SiteSearch } from '#lib/data/search.ts';
	import { type Site, siteTitle } from '#lib/data/sites.ts';
	import { useSingleKeys } from '#lib/state/preferences.ts';
	import { asset } from '$app/paths';
	import { sitesText } from './count.ts';
	import Glyph from './Glyph.svelte';

	interface Props {
		search: SiteSearch;
		/** Null until they loaded. */
		sites: Site[] | null;
		/** Whether the map leaves out some sites. */
		filtered: boolean;
		/** The sites will not come any more. */
		pageFailed: boolean;
		singleKeys: boolean;
		/** Called when the dialog has closed and given the focus back. */
		onpick(result: SearchResult): void;
	}
	let { search, sites, filtered, pageFailed, singleKeys = $bindable(), onpick }: Props = $props();

	const LIMIT = 40;

	let dialog: HTMLDialogElement;
	let input: HTMLInputElement;
	let list = $state<HTMLElement>();

	let query = $state('');
	/** The last answer. It stays while the next one is on its way. */
	let answer = $state.raw<{ query: string; results: SearchResult[] } | null>(null);
	let failed = $state(false);
	let logos = $state.raw<Logos | null>(null);
	const logoOf = (operator: string | null | undefined): Logo | null =>
		operator && logos ? (logos[operator] ?? null) : null;
	function resultLogo(result: SearchResult, site: Site | undefined): Logo | null {
		const operator =
			result.kind === 'operator' ? result.name : result.kind === 'site' ? site?.operator : null;
		return logoOf(operator);
	}
	function loadLogoSafely() {
		if (logos) return;
		loadLogos(new URL(asset('data/logos.json'), location.href).href).then(
			(map) => {
				logos = map;
			},
			() => {}
		);
	}
	/** Position of the row that Enter picks, or -1. */
	let active = $state(-1);
	let announcement = $state('');
	let asked = Promise.resolve();

	const siteOf = $derived(new Map(sites?.map((site) => [site.id, site])));
	const rows = $derived(
		(sites && answer?.results.flatMap((result) => describe(result) ?? [])) ?? []
	);
	const isBlank = $derived(!answer?.query.trim());

	function describe(result: SearchResult) {
		// A site opens, as anyone expects. The others say what they do.
		if (result.kind === 'coordinates') {
			return {
				result,
				title: `${result.lat}, ${result.lon}`,
				detail: 'Coordinates. Goes there and shows nearby sites.'
			};
		}
		if (result.kind === 'operator') {
			return { result, title: result.name, detail: 'Operator. Shows only its sites.' };
		}
		if (result.kind === 'country') {
			const detail = 'Country. Shows only its sites.';
			return { result, title: countryName(result.code), detail };
		}
		if (result.kind === 'city') {
			const action = filtered ? 'Goes there, clears the filter.' : 'Goes there.';
			const detail = `City, ${countryName(result.country)}. ${action}`;
			return { result, title: result.name, detail };
		}
		const site = siteOf.get(result.id);
		if (!site) return;
		const { operator, city, country } = site;
		const title = siteTitle(site);
		const detail = [title !== operator && operator, result.address, city, countryName(country)];
		return { result, site, title, detail: detail.filter(Boolean).join(', ') };
	}

	/** @param anchor what it opens in place of */
	export function show(anchor: DOMRect, text: string) {
		if (anchor.width > 0) {
			dialog.style.setProperty('--top', `${anchor.top}px`);
			dialog.style.setProperty('--left', `${anchor.left}px`);
		}
		if (text) query = text;
		if (text || !answer) ask();
		loadLogoSafely();
		dialog.showModal();
		if (text) input.setSelectionRange(text.length, text.length);
		else input.select();
	}

	function ask() {
		const asking = query;
		failed = false;
		asked = search.find(asking, LIMIT).then(
			(results) => {
				if (asking !== query) return;
				answer = { query: asking, results };
				active = asking.trim() ? 0 : -1;
				list?.scrollTo(0, 0);
			},
			() => {
				if (asking !== query) return;
				answer = null;
				failed = true;
			}
		);
	}

	function pick(result: SearchResult) {
		dialog.close();
		onpick(result);
	}

	/** Enter often comes before the answer to the last letter does. */
	async function pickActive() {
		const waited = asked;
		await waited;
		const row = rows[active];
		if (waited === asked && dialog.open && row) pick(row.result);
	}

	function move(to: number) {
		active = (to + rows.length) % rows.length;
		document.getElementById(`search-${active}`)?.scrollIntoView({ block: 'nearest' });
	}

	function onInputKey(event: KeyboardEvent) {
		if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
			return;
		if (event.key === 'Enter') pickActive();
		else if (rows.length === 0) return;
		else if (event.key === 'ArrowDown') move(active + 1);
		else if (event.key === 'ArrowUp') move(Math.max(active, 0) - 1);
		else if (event.key === 'Home') move(0);
		else if (event.key === 'End') move(-1);
		else return;
		event.preventDefault();
	}

	/** Closes here, so that the page never sees the key and keeps its selected site. */
	function onDialogKey(event: KeyboardEvent) {
		if (event.key !== 'Escape' || event.isComposing) return;
		event.preventDefault();
		event.stopPropagation();
		dialog.close();
	}

	// Once the typing pauses, not on every key.
	$effect(() => {
		let text = '';
		if (failed) text = 'Search did not load.';
		else if (answer && sites && !isBlank) {
			text = `${rows.length} ${rows.length === 1 ? 'result' : 'results'}.`;
			if (rows.length === 0) text = `No match for ${answer.query}.`;
			if (rows.length === LIMIT) text = `The best ${LIMIT} results.`;
		}
		const timer = setTimeout(() => {
			announcement = text;
		}, 700);
		return () => clearTimeout(timer);
	});
</script>

<!-- A press beside it closes it. Its own content covers all of it. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
	bind:this={dialog}
	aria-label="Search"
	onkeydown={onDialogKey}
	onmousedown={(event) => {
		if (event.target === input) return;
		// The focus stays in the field, whatever else is pressed.
		event.preventDefault();
		if (event.target === dialog) dialog.close();
	}}
>
	<div class="field">
		<svg viewBox="0 0 16 16" aria-hidden="true">
			<circle cx="6.5" cy="6.5" r="4.75" />
			<path d="m10 10 4.5 4.5" />
		</svg>
		<input
			bind:this={input}
			bind:value={query}
			type="text"
			role="combobox"
			aria-label="Search"
			aria-autocomplete="list"
			aria-expanded={rows.length > 0}
			aria-controls="search-results"
			aria-activedescendant={rows[active] && `search-${active}`}
			placeholder="Site, operator, place or 52.52, 13.40"
			autocomplete="off"
			autocapitalize="off"
			autocorrect="off"
			spellcheck="false"
			enterkeyhint="search"
			maxlength="100"
			oninput={ask}
			onkeydown={onInputKey}
		>
		<button type="button" class="close" aria-label="Close search" onclick={() => dialog.close()}>
			<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" /></svg>
		</button>
	</div>

	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<!-- biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable results need focus to scroll by keyboard -->
	<section bind:this={list} class="found" aria-label="Search results" tabindex="0">
		{#if failed}
			<p class="fault">Search did not load.</p>
			<p>The map still works.</p>
			<button type="button" class="action" onclick={ask}>Try again</button>
		{:else if !sites && pageFailed}
			<p class="fault">This page did not load completely.</p>
			<button type="button" class="action" onclick={() => location.reload()}>Reload page</button>
		{:else if !answer || !sites}
			<p class="wait">Loading the search index.</p>
		{:else if rows.length === 0}
			<p>No match for “<bdi>{answer.query}</bdi>”.</p>
			<p class="hint">
				Try fewer words, an operator, city, country, site code or coordinates such as 52.52, 13.40.
			</p>
		{:else}
			{#if isBlank}
				<p class="hint">
					Finds names, addresses, codes such as IAD39 and coordinates such as 52.52, 13.40. Most
					sites:
				</p>
			{/if}
			<div
				id="search-results"
				role="listbox"
				tabindex="-1"
				aria-label={isBlank ? 'Most sites' : 'Results'}
			>
				{#each rows as { result, site, title, detail }, i (result)}
					<!-- svelte-ignore a11y_click_events_have_key_events -->
					<!-- biome-ignore lint/a11y/useKeyWithClickEvents: the field handles the keys -->
					<div
						id="search-{i}"
						role="option"
						tabindex="-1"
						aria-selected={i === active}
						onclick={() => pick(result)}
						onpointermove={({ pointerType }) => {
							if (pointerType === 'mouse') active = i;
						}}
					>
						{#if resultLogo(result, site)}
							<img
								class="result-logo"
								src={resultLogo(result, site)?.path}
								alt=""
								loading="lazy"
								decoding="async"
							>
						{:else if site}
							<Glyph precision={site.precision} status={site.status} />
						{:else if result.kind === 'coordinates'}
							<svg viewBox="-13 -13 26 26" class="kind" aria-hidden="true">
								<circle r="8" />
								<path d="M0-12v4M0 8v4M-12 0h4M8 0h4" />
							</svg>
						{:else}
							<svg viewBox="-13 -13 26 26" class="kind" aria-hidden="true">
								{#if result.kind === 'operator'}
									<path d="M-7 9V-9H3V9M3-3h5V9M-10 9h20M-4-5h4M-4-1h4M-4 3h4" />
								{:else if result.kind === 'country'}
									<circle r="9" />
									<ellipse rx="4" ry="9" />
									<path d="M-9 0H9" />
								{:else}
									<path d="M0 10C-4 4-7 1-7-3a7 7 0 0 1 14 0c0 4-3 7-7 13z" />
									<circle cy="-3" r="2.5" />
								{/if}
							</svg>
						{/if}
						<span class="text">
							<bdi class="title">{title}</bdi>
							<bdi class="detail">{detail}</bdi>
						</span>
						{#if result.kind === 'site' && site}
							<span class={['side', site.status === 'operating' && 'unseen']}>
								{STATUS_LABEL[site.status]}
							</span>
							<span class="unseen">Precision: {PRECISION_LABEL[site.precision]}</span>
						{:else if result.kind !== 'site' && result.kind !== 'coordinates'}
							<span class="side">{sitesText(result.count)}</span>
						{:else}
							<span class="unseen">Coordinates</span>
						{/if}
					</div>
				{/each}
			</div>
			{#if rows.length === LIMIT}
				<p class="hint">The best {LIMIT} matches. Add a word to narrow them.</p>
			{/if}
		{/if}
	</section>

	<div class="keys">
		<span><kbd>↑</kbd> <kbd>↓</kbd> choose</span>
		<span><kbd>Enter</kbd> open</span>
		<span><kbd>Esc</kbd> close</span>
		<label>
			<input type="checkbox" bind:checked={singleKeys} onchange={() => useSingleKeys(singleKeys)}>
			Open with <kbd>/</kbd>
		</label>
	</div>
	<div class="unseen" aria-live="polite">{announcement}</div>
</dialog>

<style>
	/* Phone: the whole screen. */
	dialog {
		position: fixed;
		inset: 0;
		flex-direction: column;
		width: 100%;
		max-width: none;
		height: 100dvh;
		max-height: none;
		padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom)
			env(safe-area-inset-left);
		overflow: hidden;
		border: 0 solid var(--line);
		background: var(--panel);
		color: var(--text);
	}

	dialog[open] {
		display: flex;
	}

	dialog::backdrop {
		background: color-mix(in srgb, var(--ground) 40%, transparent);
	}

	.field {
		display: flex;
		flex: none;
		align-items: center;
		border-bottom: 1px solid var(--line);
	}

	svg {
		flex: none;
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	.result-logo {
		flex: none;
		width: 1.625rem;
		height: 1.625rem;
		object-fit: contain;
		background: var(--text);
	}

	.field > svg {
		margin-left: 0.75rem;
	}

	[role='combobox'] {
		flex: 1;
		min-width: 0;
		height: 2.75rem;
		margin-left: 0.25rem;
		padding-inline: 0.25rem 0.5rem;
		border: 0;
		outline-offset: -2px;
		background: none;
		color: inherit;
		font: inherit;
		caret-color: var(--signal);
	}

	[role='combobox']::placeholder {
		color: var(--muted);
		opacity: 1;
	}

	/* Safari zooms the page into a smaller field. */
	@media (pointer: coarse) {
		[role='combobox'] {
			font-size: 1rem;
		}
	}

	button {
		cursor: pointer;
		transition: color 150ms;
	}

	.close {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
	}

	button:hover {
		color: var(--signal);
	}

	.close:focus-visible {
		outline-offset: -2px;
	}

	.found {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	.found:focus-visible {
		outline-offset: -2px;
	}

	p {
		padding: 0.75rem 0.75rem 0;
		overflow-wrap: anywhere;
	}

	p:last-child {
		padding-bottom: 0.75rem;
	}

	.hint {
		padding-top: 0.5rem;
		padding-bottom: 0.5rem;
		color: var(--muted);
		font-size: 0.75rem;
	}

	.fault {
		color: var(--fault);
	}

	/* Mostly there before anyone could read it. */
	.wait {
		animation: appear 1ms 300ms backwards;
	}

	@keyframes appear {
		from {
			visibility: hidden;
		}
	}

	.action {
		min-height: 2.75rem;
		margin: 0.75rem;
		padding-inline: 1rem;
		border: 1px solid var(--line);
		color: var(--signal);
	}

	[role='option'] {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.625rem;
		min-height: 2.75rem;
		padding: 0.375rem 0.75rem 0.375rem 0.5rem;
		cursor: pointer;
	}

	[aria-selected='true'] {
		outline: 1px solid var(--signal);
		outline-offset: -1px;
		background: color-mix(in srgb, var(--signal) 10%, transparent);
	}

	.kind {
		width: 1.625rem;
		height: 1.625rem;
		stroke-width: 1.25;
		color: var(--muted);
	}

	.text {
		display: grid;
		flex: 1;
		min-width: 0;
		line-height: 1.125rem;
		overflow-wrap: anywhere;
	}

	.detail {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.side {
		flex: none;
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.keys {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 1rem;
		padding: 0.5rem 0.75rem;
		border-top: 1px solid var(--line);
		color: var(--muted);
		font-size: 0.75rem;
	}

	kbd {
		padding-inline: 0.25rem;
		border: 1px solid var(--line);
		font: inherit;
	}

	label {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		min-height: 1.5rem;
		margin-left: auto;
		cursor: pointer;
	}

	@media (hover: none) and (pointer: coarse) {
		.keys {
			display: none;
		}
	}

	@media (min-width: 40em) {
		dialog {
			inset: var(--top, 1rem) auto auto var(--left, 1rem);
			width: min(36rem, 100vw - var(--left, 1rem) - 1rem);
			height: auto;
			max-height: min(40rem, 100dvh - var(--top, 1rem) - 1rem);
			padding: 0;
			border-width: 1px;
		}

		/* Lies exactly on the button, which has the same border. */
		.field {
			height: calc(2.75rem - 1px);
		}
	}

	/* Under the button there would be no room for the results. */
	@media (min-width: 40em) and (max-height: 32em) {
		dialog {
			top: 1rem;
			max-height: calc(100dvh - 2rem);
		}
	}
</style>
