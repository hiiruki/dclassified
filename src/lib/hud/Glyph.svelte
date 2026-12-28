<script lang="ts">
	import type { Precision, Status } from '#lib/data/schema.ts';

	let { precision, status }: { precision: Precision; status: Status } = $props();
</script>

<!-- Repeats the drawings in `#lib/map/markers.ts`: the shape is the precision, the fill the status. -->
<svg viewBox="-13 -13 26 26" class={status} aria-hidden="true">
	{#if precision === 'city'}
		<circle class="dashed" r="9.25" pathLength="8" />
	{:else if precision === 'country'}
		<circle class="dashed" r="11.75" pathLength="10" />
	{:else if precision === 'building'}
		<rect x="-8.5" y="-8.5" width="17" height="17" />
		{#if status === 'operating'}
			<rect class="solid" x="-5" y="-5" width="10" height="10" />
		{:else}
			<rect x="-4.5" y="-4.5" width="9" height="9" />
		{/if}
		{#if status === 'construction'}
			<path class="solid" d="M-4.5 0h9v4.5h-9z" />
		{/if}
	{:else}
		<circle r="8.5" />
		{#if status === 'operating'}
			<circle class="solid" r="5" />
		{:else}
			<circle r="4.5" />
		{/if}
		{#if status === 'construction'}
			<path class="solid" d="M-4.5 0a4.5 4.5 0 0 0 9 0z" />
		{/if}
	{/if}
</svg>

<style>
	svg {
		flex: none;
		width: 1.625rem;
		height: 1.625rem;
		margin-block: -0.1875rem;
		fill: none;
		stroke: currentColor;
		color: var(--notice);
	}

	.operating {
		color: var(--site);
	}

	.solid {
		fill: currentColor;
		stroke: none;
	}

	.dashed {
		stroke-width: 1.5;
		stroke-dasharray: 0.62 0.38;
	}
</style>
