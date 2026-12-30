<script lang="ts">
	import { COVERAGE_LABEL } from '#lib/map/coverage.ts';
	import type { CoverageMetric } from '#lib/map/types.ts';

	interface Props {
		weighted?: boolean;
		onweight?: (on: boolean) => void;
		heatmap?: boolean;
		onheatmap?: (on: boolean) => void;
		coverage?: CoverageMetric | null;
		oncoverage?: (metric: CoverageMetric | null) => void;
	}
	let {
		weighted = false,
		onweight,
		heatmap = false,
		onheatmap,
		coverage = null,
		oncoverage
	}: Props = $props();
</script>

<details class="display panel">
	<summary class="label">Map display</summary>
	<div class="content">
		<fieldset>
			<legend class="label">Cluster labels</legend>
			<label class="row">
				<input
					type="checkbox"
					checked={weighted}
					onchange={({ currentTarget }) => onweight?.(currentTarget.checked)}
				>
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
				>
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
			<legend class="label">Coverage grid</legend>
			<label class="row">
				<span class="label">Show</span>
				<select
					value={coverage ?? ''}
					onchange={({ currentTarget }) =>
						oncoverage?.((currentTarget.value || null) as CoverageMetric | null)}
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
		padding: 0.75rem;
		border: 1px solid var(--line);
		background: var(--panel);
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

	.note {
		margin-top: 0.5rem;
		color: var(--muted);
		font-size: 0.75rem;
		line-height: 1.4;
	}
</style>
