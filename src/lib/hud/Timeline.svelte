<script lang="ts">
	import { onDestroy } from 'svelte';
	import type { Site } from '#lib/data/sites.ts';
	import type { Filter } from '#lib/state/filter.ts';
	import { count } from './count.ts';

	interface Props {
		/** All sites, before the filter. Null until they loaded. */
		sites: Site[] | null;
		filter: Filter;
		onfilter(filter: Filter): void;
	}
	let { sites, filter, onfilter }: Props = $props();

	const bounds = $derived.by(() => {
		let min = Number.POSITIVE_INFINITY;
		let max = Number.NEGATIVE_INFINITY;
		for (const { yearBuilt } of sites ?? []) {
			if (yearBuilt == null) continue;
			min = Math.min(min, yearBuilt);
			max = Math.max(max, yearBuilt);
		}
		return Number.isFinite(min) ? { min, max } : null;
	});
	const known = $derived(sites?.filter(({ yearBuilt }) => yearBuilt != null) ?? []);
	const unknown = $derived((sites?.length ?? 0) - known.length);
	const current = $derived(filter.built ?? bounds?.max ?? null);
	const dated = $derived(
		filter.built === null
			? null
			: known.filter(({ yearBuilt }) => (yearBuilt as number) <= (filter.built as number)).length
	);

	let playing = $state(false);
	let timer: ReturnType<typeof setInterval> | undefined;

	function stop() {
		playing = false;
		if (timer !== undefined) clearInterval(timer);
		timer = undefined;
	}

	function play() {
		if (playing) {
			stop();
			return;
		}
		if (!bounds) return;
		let year =
			filter.built === null || filter.built >= bounds.max
				? bounds.min
				: Math.max(bounds.min, filter.built + 1);
		const step = () => {
			onfilter({ ...filter, built: year });
			if (year >= bounds.max) stop();
			else year++;
		};
		playing = true;
		step();
		if (playing) timer = setInterval(step, 600);
	}

	function setYear(year: number) {
		stop();
		onfilter({ ...filter, built: year });
	}

	onDestroy(stop);
</script>

{#if bounds}
	<section
		class={['timeline panel', filter.built !== null && 'active']}
		aria-label="Year built timeline"
	>
		<div class="controls">
			<button
				type="button"
				class="play"
				aria-label={playing ? 'Pause year playback' : 'Play year playback'}
				aria-pressed={playing}
				title={playing ? 'Pause year playback' : 'Play year playback'}
				onclick={play}
			>
				{#if playing}
					<svg viewBox="0 0 12 12" aria-hidden="true">
						<path d="M2.5 2h2.5v8H2.5zM7 2h2.5v8H7z" />
					</svg>
				{:else}
					<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2 10 6 3 10z" /></svg>
				{/if}
			</button>
			<label class="slider">
				<span class="label">Built by</span>
				<input
					type="range"
					min={bounds.min}
					max={bounds.max}
					step="1"
					value={current ?? bounds.max}
					aria-label="Built by"
					aria-valuetext={filter.built === null ? 'Any year' : `Built by ${filter.built}`}
					oninput={({ currentTarget }) => setYear(Number(currentTarget.value))}
				>
			</label>
			{#if filter.built !== null}
				<button
					type="button"
					class="clear"
					aria-label="Clear year filter"
					onclick={() => {
						stop();
						onfilter({ ...filter, built: null });
					}}
				>
					Any
				</button>
			{/if}
		</div>
		<p class="summary">
			<span class="year">{filter.built === null ? 'Any year' : `Up to ${filter.built}`}</span>
			{#if dated !== null}
				<span>{count(dated)} sites</span>
			{:else}
				<span>{count(known.length)} with year</span>
			{/if}
			<span class="unknown">{count(unknown)} no year</span>
		</p>
	</section>
{/if}

<style>
	.timeline {
		grid-area: timeline;
		display: grid;
		gap: 0.25rem;
		min-width: 0;
		padding: 0.375rem 0.75rem;
	}

	.controls {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	button {
		flex: none;
		min-width: 2.75rem;
		min-height: 2.75rem;
		border: 1px solid var(--line);
		color: var(--text);
		cursor: pointer;
	}

	button:hover {
		color: var(--signal);
	}

	button:focus-visible {
		outline-offset: -2px;
	}

	.play[aria-pressed='true'] {
		border-color: var(--signal);
		background: var(--signal);
		color: var(--ground);
	}

	.play svg {
		width: 0.75rem;
		height: 0.75rem;
		margin: auto;
		fill: currentColor;
	}

	.slider {
		display: flex;
		flex: 1;
		align-items: center;
		gap: 0.5rem;
		min-width: 0;
	}

	.slider .label {
		flex: none;
		color: var(--muted);
	}

	input[type='range'] {
		flex: 1;
		min-width: 0;
		accent-color: var(--signal);
		cursor: pointer;
	}

	.clear {
		padding-inline: 0.5rem;
		font-size: 0.75rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.year {
		color: var(--text);
	}

	@media (max-width: 39.99em) {
		.timeline {
			margin: 0 0.5rem 0.5rem;
			gap: 0;
			padding-block: 0.25rem;
		}

		.slider .label {
			display: none;
		}

		.summary {
			display: none;
		}

		.timeline.active .summary {
			display: flex;
		}
	}

	@media (min-width: 40em) {
		.timeline {
			align-self: end;
			width: min(100%, 30rem);
			margin: 0 0 0.5rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.timeline * {
			transition: none;
		}
	}
</style>
