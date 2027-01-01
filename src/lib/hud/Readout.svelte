<script lang="ts">
	import type { MapView } from '#lib/map/types.ts';
	import type { Entry } from '#lib/state/log.svelte.ts';
	import { viewText } from './view.ts';

	let {
		entries,
		performance = false,
		fps = null
	}: { entries: Entry[]; performance?: boolean; fps?: number | null } = $props();

	const VALUES = [
		['lat', 'Lat', 'Latitude'],
		['lon', 'Lon', 'Longitude'],
		['zoom', 'Zoom', null],
		['pitch', 'Pitch', null],
		['heading', 'Hdg', 'Heading'],
		['inView', 'In view', 'Sites in view']
	] as const;

	let values: HTMLElement;
	/** Runs up to 10 times a second, so it writes to the page directly. */
	export function update(view: MapView) {
		const text = viewText(view);
		VALUES.forEach(([key], i) => {
			const value = values.children[i]?.lastElementChild;
			if (value && value.textContent !== text[key]) value.textContent = text[key];
		});
	}

	const id = $props.id();
	let open = $state(false);
	let atEnd = true;
	function toggle() {
		open = !open;
		atEnd = true;
	}

	/** Follows new entries, unless the visitor is reading older ones. */
	const follow = (log: HTMLElement) => {
		// It scrolls and holds nothing to focus, so it takes the focus itself.
		log.tabIndex = 0;
		if (entries.length && atEnd) log.scrollTop = log.scrollHeight;
	};
	const time = new Intl.DateTimeFormat('en-GB', { timeStyle: 'medium' });
</script>

<section
	class={['readout panel', open && 'open', performance && 'performance']}
	aria-label="Readout"
>
	<button type="button" aria-expanded={open} aria-controls={id} onclick={toggle}>
		<span class="label narrow">Readout</span>
		<span class="label wide">Log</span>
		<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 8 4-4 4 4" /></svg>
	</button>
	<div {id} class="more">
		<dl bind:this={values}>
			{#each VALUES as [key, label, name] (key)}
				<div class={key}>
					<dt class="label">
						{#if name}
							<abbr title={name}>{label}</abbr>
						{:else}
							{label}
						{/if}
					</dt>
					<dd>–</dd>
				</div>
			{/each}
			{#if performance}
				<div class="fps">
					<dt class="label">FPS</dt>
					<dd>{fps === null ? '–' : fps}</dd>
				</div>
			{/if}
		</dl>
		{#if open}
			<section
				class="log"
				aria-label="Log"
				{@attach follow}
				onscroll={({ currentTarget: { scrollTop, clientHeight, scrollHeight } }) => {
					atEnd = scrollTop + clientHeight > scrollHeight - 8;
				}}
			>
				<ol>
					{#each entries as { id, time: at, action, detail } (id)}
						<li>
							<time datetime={at.toISOString()}>{time.format(at)}</time>
							<span class="label">{action}</span>
							<span class="detail">{detail}</span>
						</li>
					{:else}
						<li>Nothing happened yet.</li>
					{/each}
				</ol>
			</section>
		{/if}
	</div>
</section>

<style>
	/* Closed, a button. Open, everything stands above it and takes no room from the others. */
	.readout {
		position: relative;
	}

	button {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding-inline: 0.75rem;
		cursor: pointer;
	}

	button .label {
		font-weight: 700;
	}

	button:hover {
		color: var(--signal);
	}

	button:focus-visible {
		outline-offset: -2px;
	}

	svg {
		width: 0.75rem;
		height: 0.75rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		transition: rotate 150ms;
	}

	.open svg {
		rotate: 180deg;
	}

	.wide {
		display: none;
	}

	.more {
		position: absolute;
		right: -1px;
		bottom: 100%;
		z-index: 1;
		display: none;
		width: min(100vw - 1rem, 24rem);
		border: 1px solid var(--line);
		background: var(--panel);
	}

	.open .more {
		display: block;
	}

	dl {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.25rem 1.5rem;
		padding: 0.5rem 0.75rem;
	}

	dl div {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.375rem;
	}

	dt {
		color: var(--muted);
		white-space: nowrap;
	}

	abbr {
		text-decoration: none;
	}

	dd {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.log {
		overflow-y: auto;
		max-height: min(12rem, 40dvh);
		padding: 0.5rem 0.75rem;
		border-top: 1px solid var(--line);
		overscroll-behavior: contain;
	}

	.log:focus-visible {
		outline-offset: -2px;
	}

	li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 0.75rem;
		line-height: 1.25rem;
	}

	time {
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.detail {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	/* Nothing to read out and nothing to log. */
	@media (scripting: none) {
		.readout {
			display: none;
		}
	}

	/* The button stands beside the filter, with the free side to its right. */
	@media (min-width: 60em), (min-width: 48em) and (max-height: 40em) {
		.more {
			right: auto;
			left: -1px;
		}
	}

	/* Room for the values in one line. Only the log stays behind the button. */
	@media (min-width: 64em) and (min-height: 40.01em) {
		.readout {
			display: flex;
			align-items: center;
		}

		.wide {
			display: inline;
		}

		.narrow {
			display: none;
		}

		.more,
		.open .more {
			display: contents;
		}

		button {
			order: 1;
			min-height: 1.75rem;
			border-left: 1px solid var(--line);
		}

		dl {
			display: flex;
			gap: 0.875rem;
			padding-block: 0;
		}

		dl div {
			justify-content: start;
		}

		/* As wide as the longest value, so that nothing moves while the digits change. */
		.lat dd {
			min-width: 9ch;
		}

		.lon dd {
			min-width: 10ch;
		}

		.zoom dd,
		.heading dd {
			min-width: 4ch;
		}

		.pitch dd {
			min-width: 3ch;
		}

		.inView dd {
			min-width: 5ch;
		}

		.fps dd {
			min-width: 3ch;
		}

		.log {
			position: absolute;
			bottom: calc(100% + 0.5rem);
			left: -1px;
			width: 30rem;
			border: 1px solid var(--line);
			background: var(--panel);
		}

		/* FPS adds a seventh value; tighten the row so it still fits beside the filter. */
		.performance dl {
			gap: 0.5rem;
			padding-inline: 0.5rem;
		}

		.performance button {
			padding-inline: 0.5rem;
		}
	}

	@media (min-width: 64em) and (min-height: 40.01em) and (pointer: coarse) {
		button {
			min-height: 2.75rem;
		}
	}
</style>
