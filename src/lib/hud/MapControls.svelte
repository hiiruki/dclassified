<script lang="ts">
	import type { SiteMap } from '#lib/map/types.ts';

	/** Without a map the buttons hold their place but do nothing. */
	let {
		map,
		located = false,
		locating = false,
		measuring = false,
		performance = false,
		onvisible,
		onlocate,
		onmeasure,
		onperformance
	}: {
		map: SiteMap | undefined;
		located?: boolean;
		locating?: boolean;
		measuring?: boolean;
		performance?: boolean;
		onvisible?: () => void;
		onlocate?: () => void;
		onmeasure?: () => void;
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
		aria-label="Open visible sites in list"
		title="Open visible sites in list"
		disabled={!map}
		onclick={() => onvisible?.()}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true">
			<path d="M4 4h12v12H4zM7 8h6M7 12h6" />
		</svg>
	</button>
	<button
		type="button"
		aria-label="My location"
		title={locating ? 'Finding my location' : located ? 'Hide my location' : 'Show my location'}
		aria-pressed={located}
		aria-busy={locating}
		disabled={!map}
		onclick={() => {
			if (!locating) onlocate?.();
		}}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true">
			<circle cx="10" cy="10" r="5.5" />
			<path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4" />
		</svg>
	</button>
	<button
		type="button"
		aria-label="Measure distance"
		title={measuring ? 'Cancel measuring' : 'Measure straight-line distance'}
		aria-pressed={measuring}
		disabled={!map}
		onclick={() => onmeasure?.()}
	>
		<svg viewBox="0 0 20 20" aria-hidden="true">
			<path d="M3.5 16.5 16.5 3.5M3.5 13.5v3h3M13.5 3.5h3v3" />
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

	button[aria-busy='true'] {
		cursor: progress;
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

	@media (max-width: 39.99em) and (min-height: 26.01em) {
		.controls {
			display: grid;
			grid-template-columns: repeat(2, 2.75rem);
		}

		button + button {
			border-top: 0;
			border-left: 0;
		}

		button:nth-child(even) {
			border-left: 1px solid var(--line);
		}

		button:nth-child(n + 3) {
			border-top: 1px solid var(--line);
		}
	}

	@media (max-height: 26em), (min-width: 60em), (min-width: 48em) and (max-height: 40em) {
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
