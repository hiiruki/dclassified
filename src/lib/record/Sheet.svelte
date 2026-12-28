<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		heading: string;
		/** `locked`: the place is known. `marked`: only its area is. */
		target?: 'locked' | 'marked';
		closeLabel: string;
		onclose(): void;
		children: Snippet;
	}
	let { heading, target, closeLabel, onclose, children }: Props = $props();

	const id = $props.id();
</script>

<section class="record panel" aria-labelledby={id}>
	<div class={['banner', target]}>
		<h2 {id} tabindex="-1">{heading}</h2>
		<button type="button" aria-label={closeLabel} title={closeLabel} onclick={onclose}>
			<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m1.5 1.5 9 9m0-9-9 9" /></svg>
		</button>
	</div>
	{@render children()}
</section>

<style>
	/* Narrow screens: a sheet above the attribution, with the map in view above it. */
	section {
		/* Holds the `unseen` texts, which are absolute and would stretch the page. */
		position: relative;
		grid-area: record;
		overflow-y: auto;
		/* The row gives what the screen has left, down to the banner and one line. */
		min-height: 5.75rem;
		max-height: 60dvh;
		border-width: 1px 0 0;
		overscroll-behavior: contain;
	}

	.banner {
		position: sticky;
		top: 0;
		z-index: 1;
		display: flex;
		flex: none;
		align-items: start;
		border-bottom: 1px solid var(--line);
		background: var(--panel);
	}

	h2 {
		flex: 1;
		min-width: 0;
		padding: 0.625rem 0 0.625rem max(1rem, env(safe-area-inset-left));
		font-weight: 700;
		line-height: 1.5rem;
		overflow-wrap: anywhere;
		text-wrap: pretty;
	}

	button {
		display: grid;
		flex: none;
		place-items: center;
		width: 2.75rem;
		height: 2.75rem;
		margin-right: env(safe-area-inset-right);
		cursor: pointer;
	}

	button:hover {
		color: var(--signal);
	}

	svg {
		width: 0.75rem;
		height: 0.75rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	:is(h2, button):focus-visible {
		outline-offset: -4px;
	}

	:is(.locked, .marked) h2 {
		font-size: 1rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.locked {
		border: 0;
		background: var(--lock);
		color: var(--ground);
	}

	.locked :focus-visible {
		outline-color: var(--ground);
	}

	.locked button:hover {
		background: var(--ground);
		color: var(--lock);
	}

	/* Hollow and dashed, as on the map: an area, not a place. */
	.marked {
		border: 1px dashed var(--lock);
		color: var(--lock);
	}

	section:has(:global([aria-expanded='true'])) {
		min-height: 12rem;
	}

	/* A banner that stays would leave no room for the record. */
	@media (max-height: 26em) {
		.banner {
			position: static;
		}
	}

	@media (min-width: 40em) {
		section {
			margin-top: 0.5rem;
			border-width: 1px;
		}
	}

	@media (min-width: 60em), (min-width: 48em) and (max-height: 40em) {
		section {
			align-self: start;
			margin: 0 0 0.5rem;
			max-height: calc(100% - 0.5rem);
		}
	}
</style>
