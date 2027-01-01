<script lang="ts">
	import { COVERAGE_LABEL } from '#lib/map/coverage.ts';
	import type { CoverageMetric } from '#lib/map/types.ts';
	import { count } from './count.ts';

	interface Props {
		flat?: boolean;
		onflat?: (on: boolean) => void;
		weighted?: boolean;
		onweight?: (on: boolean) => void;
		heatmap?: boolean;
		onheatmap?: (on: boolean) => void;
		capacity?: boolean;
		oncapacity?: (on: boolean) => void;
		capacityCoverage?: { known: number; total: number } | null;
		coverage?: CoverageMetric | null;
		oncoverage?: (metric: CoverageMetric | null) => void;
	}
	let {
		flat = false,
		onflat,
		weighted = false,
		onweight,
		heatmap = false,
		onheatmap,
		capacity = false,
		oncapacity,
		capacityCoverage = null,
		coverage = null,
		oncoverage
	}: Props = $props();
</script>

<details class="display panel">
	<summary class="label">
		<svg class="display-icon" viewBox="0 0 20 20" aria-hidden="true">
			<path d="M3 5h14M3 10h14M3 15h14" />
			<circle cx="7" cy="5" r="1.5" />
			<circle cx="13" cy="10" r="1.5" />
			<circle cx="9" cy="15" r="1.5" />
		</svg>
		<span class="display-label">Map display</span>
	</summary>
	<div class="content">
		<fieldset>
			<legend class="label">View</legend>
			<label class="row">
				<input
					type="checkbox"
					checked={flat}
					onchange={({ currentTarget }) => onflat?.(currentTarget.checked)}
				/>
				<span class="label">2D flat map</span>
			</label>
			{#if flat}
				<p class="note">No globe. North up, seen from above. Tilt and orbit are off.</p>
			{/if}
		</fieldset>
		<fieldset>
			<legend class="label">Cluster labels</legend>
			<label class="row">
				<input
					type="checkbox"
					checked={weighted}
					onchange={({ currentTarget }) => onweight?.(currentTarget.checked)}
				/>
				<span class="label">Known capacity (MW)</span>
			</label>
		</fieldset>
		<fieldset>
			<legend class="label">Heatmap</legend>
			<label class="row">
				<input
					type="checkbox"
					checked={heatmap}
					onchange={({ currentTarget }) => onheatmap?.(currentTarget.checked)}
				/>
				<span class="label">Show site density</span>
			</label>
			{#if heatmap}
				<div class="heat-scale" aria-hidden="true"></div>
				<p class="note">
					Density of the shown sites, not capacity. Counts follow the active filters.
				</p>
			{/if}
		</fieldset>
		<fieldset>
			<legend class="label">Published capacity</legend>
			<label class="row">
				<input
					type="checkbox"
					checked={capacity}
					onchange={({ currentTarget }) => oncapacity?.(currentTarget.checked)}
				/>
				<span class="label">Show capacity circles</span>
			</label>
			{#if capacity}
				<ul class="legend capacity-legend">
					<li><span class="dot c1" aria-hidden="true"></span>1 MW</li>
					<li><span class="dot c2" aria-hidden="true"></span>10 MW</li>
					<li><span class="dot c3" aria-hidden="true"></span>100 MW</li>
					<li><span class="dot c4" aria-hidden="true"></span>1,000 MW</li>
				</ul>
				{#if capacityCoverage}
					<p class="note">
						Circle size is published capacity. {count(capacityCoverage.known)} of
						{count(capacityCoverage.total)} shown sites publish a value; sites without a value are
						not drawn.
					</p>
				{/if}
			{/if}
		</fieldset>
		<fieldset>
			<legend class="label">Coverage grid</legend>
			<label class="row">
				<span class="label">Show</span>
				<select
					value={coverage ?? ''}
					onchange={({ currentTarget }) =>
						oncoverage?.((currentTarget.value || null) as CoverageMetric | null)
					}
				>
					<option value="">Off</option>
					<option value="capacity">Known capacity</option>
					<option value="pue">Known PUE</option>
					<option value="year">Known year built</option>
				</select>
			</label>
			{#if coverage}
				<ul class="legend">
					<li><span class="swatch none" aria-hidden="true"></span>No data</li>
					<li>
						<span class="swatch" aria-hidden="true"></span>0–100% with {COVERAGE_LABEL[coverage]}
					</li>
				</ul>
				<p class="note">
					Share of shown sites with a published value in each grid cell. Cells with sites but no
					value are marked no data.
				</p>
			{/if}
		</fieldset>
	</div>
</details>

<style>
	.display {
		position: relative;
	}

	summary {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		padding-inline: 0.75rem;
		color: var(--text);
		cursor: pointer;
		list-style: none;
		transition: color 150ms;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.display-icon {
		display: none;
		flex: none;
		width: 0.875rem;
		height: 0.875rem;
		fill: var(--panel);
		stroke: currentColor;
		stroke-width: 1.5;
	}

	summary:hover {
		color: var(--signal);
	}

	summary:focus-visible {
		outline-offset: -2px;
	}

	.content {
		position: absolute;
		right: 0;
		bottom: calc(100% + 0.375rem);
		z-index: 2;
		display: grid;
		gap: 0.75rem;
		width: min(17rem, calc(100vw - 1rem));
		max-height: calc(100dvh - 14rem);
		padding: 0.75rem;
		border: 1px solid var(--line);
		background: var(--panel);
		overflow-y: auto;
		overscroll-behavior: contain;
	}

	@media (max-width: 47.99em) {
		:global(.selected) .content {
			max-height: 38dvh;
		}
	}

	fieldset {
		min-width: 0;
		border: 0;
	}

	legend {
		margin-bottom: 0.25rem;
		color: var(--muted);
		font-weight: 500;
	}

	.row {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2rem;
	}

	input,
	select {
		accent-color: var(--signal);
		cursor: pointer;
	}

	input {
		flex: none;
	}

	select {
		flex: 1;
		min-width: 0;
		min-height: 2.75rem;
		padding-inline: 0.5rem;
		border: 1px solid var(--line);
		border-radius: 0;
		background: var(--panel);
		color: var(--text);
		font: inherit;
	}

	.legend {
		display: grid;
		gap: 0.25rem;
		margin-top: 0.5rem;
		font-size: 0.75rem;
		color: var(--muted);
	}

	.legend li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.swatch {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		border: 1px solid var(--line);
		background: var(--signal);
		opacity: 0.55;
	}

	.swatch.none {
		background: var(--muted);
		opacity: 0.35;
	}

	.heat-scale {
		height: 0.375rem;
		margin-top: 0.5rem;
		border: 1px solid var(--line);
		background: linear-gradient(90deg, var(--panel), var(--signal), var(--notice), var(--fault));
	}

	.capacity-legend {
		grid-template-columns: repeat(2, minmax(0, 1fr));
		align-items: end;
	}

	.capacity-legend li {
		min-height: 1.25rem;
	}

	.dot {
		display: inline-block;
		flex: none;
		border: 1px solid var(--signal);
		border-radius: 50%;
		background: color-mix(in srgb, var(--signal) 16%, transparent);
	}

	.c1 {
		width: 0.35rem;
		height: 0.35rem;
	}

	.c2 {
		width: 0.5rem;
		height: 0.5rem;
	}

	.c3 {
		width: 0.75rem;
		height: 0.75rem;
	}

	.c4 {
		width: 1rem;
		height: 1rem;
	}

	.note {
		margin-top: 0.5rem;
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1.4;
	}

	@media (min-width: 48em) and (max-height: 26em) {
		.display-icon {
			display: block;
		}

		summary {
			gap: 0;
			padding-inline: 0.5rem;
		}

		.display-label {
			position: absolute;
			overflow: hidden;
			width: 1px;
			height: 1px;
			clip-path: inset(50%);
		}
	}
</style>
