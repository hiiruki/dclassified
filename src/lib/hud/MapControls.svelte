<script lang="ts">
	import type { SiteMap } from '#lib/map/types.ts';

	/** Without a map the buttons hold their place but do nothing. */
	let {
		map,
		performance = false,
		onperformance
	}: {
		map: SiteMap | undefined;
		performance?: boolean;
		onperformance?: (on: boolean) => void;
	} = $props();
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields -->
<div class="controls panel" role="group" aria-label="Map controls">
	<button
		type="button"
		aria-label="Zoom in"
		title="Zoom in"
		disabled={!map}
		onclick={() => map?.zoomIn()}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 3v14M3 10h14" /></svg>
	</button>
	<button
		type="button"
		aria-label="Zoom out"
		title="Zoom out"
		disabled={!map}
		onclick={() => map?.zoomOut()}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 10h14" /></svg>
	</button>
	<button
		type="button"
		aria-label="World view"
		title="World view"
		disabled={!map}
		onclick={() => map?.world()}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true">
			<circle cx="10" cy="10" r="7.5" />
			<ellipse cx="10" cy="10" rx="3.25" ry="7.5" />
			<path d="M2.5 10h15" />
		</svg>
	</button>
	<button
		type="button"
		aria-label="Performance mode"
		title="Performance mode"
		aria-pressed={performance}
		disabled={!map}
		onclick={() => onperformance?.(!performance)}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true">
			<path d="M3.5 14a6.5 6.5 0 1 1 13 0" />
			<path d="m10 10 3-3" />
		</svg>
	</button>
</div>

<style>
	.controls {
		grid-area: controls;
		place-self: end;
		display: flex;
		flex-direction: column;
		margin: 0.5rem 0.5rem 0.5rem 0;
	}

	button {
		display: grid;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		color: var(--text);
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	button + button {
		border-top: 1px solid var(--line);
	}

	button:hover {
		color: var(--signal);
	}

	button:active,
	button[aria-pressed='true'] {
		background: var(--signal);
		color: var(--ground);
	}

	button:focus-visible {
		outline-offset: -2px;
	}

	button:disabled {
		background: none;
		color: var(--line);
		cursor: default;
	}

	svg {
		width: 1.25rem;
		height: 1.25rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	@media (max-height: 26em) {
		.controls {
			flex-direction: row;
		}

		button + button {
			border-top: 0;
			border-left: 1px solid var(--line);
		}
	}

	@media (min-width: 40em) {
		.controls {
			margin: 0 0 0.5rem;
		}
	}

	@media (scripting: none) {
		.controls {
			display: none;
		}
	}
</style>
