<script lang="ts">
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';

	let {
		about = false,
		stats = false,
		children
	}: { about?: boolean; stats?: boolean; children: Snippet } = $props();
</script>

<div class="read">
	<header>
		<a class="wordmark" href={resolve('/')}>DCLASSIFIED</a>
		<nav aria-label="Pages">
			<a href={resolve('/')}>Map</a>
			<a href={resolve('/list')}>List</a>
			<a href={resolve('/countries')}>Countries</a>
			<a href={resolve('/stats')} aria-current={stats ? 'page' : undefined}>Stats</a>
			<a href={resolve('/timeline')}>Timeline</a>
			<a href={resolve('/about')} aria-current={about ? 'page' : undefined}>About</a>
		</nav>
	</header>
	<main>{@render children()}</main>
	<footer>
		{#if !about}
			<p>
				DCLASSIFIED maps the world's data centers from public data, with a source for every fact.
				<a href={resolve('/about')}>How it works</a>
			</p>
		{/if}
		<p>
			Contains data
			<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>. The
			dataset is available under the
			<a href="https://opendatacommons.org/licenses/odbl/1-0/">Open Database License</a>.
			<a href={resolve('/new')}>New</a> · <a href={resolve('/changes')}>Changes</a> ·
			<a href={resolve('/quality')}>Data quality</a> · <a href={resolve('/sources')}>Sources</a> ·
			<a href={resolve('/dataset')}>Dataset</a>
		</p>
	</footer>
</div>

<style>
	.read {
		display: grid;
		grid-template-rows: auto 1fr auto;
		grid-template-columns: minmax(0, 1fr);
		max-width: 70rem;
		min-height: 100dvh;
		margin-inline: auto;
		padding: env(safe-area-inset-top) max(1rem, env(safe-area-inset-right))
			env(safe-area-inset-bottom) max(1rem, env(safe-area-inset-left));
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		column-gap: 2rem;
		padding-block: 0.25rem;
		border-bottom: 1px solid var(--line);
	}

	header a {
		display: inline-block;
		line-height: 2.75rem;
	}

	.wordmark {
		color: inherit;
		font-size: 1.125rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-decoration: none;
	}

	.wordmark:hover {
		color: var(--signal);
	}

	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		min-width: 0;
		max-width: 100%;
	}

	[aria-current] {
		color: var(--text);
		font-weight: 700;
		text-decoration: none;
	}

	main {
		padding-block: 2rem 4rem;
		overflow-wrap: anywhere;
	}

	/* The text to read. Labels, values and controls keep the mono face of the instrument. */
	main :global(.prose) {
		/* About 65 characters of B612. */
		max-width: 36rem;
		font-family: 'B612', 'B612 DejaVu Fallback', 'B612 Fallback', sans-serif;
		font-size: 1rem;
		font-weight: 400;
		line-height: 1.65;
	}

	main :global(h1) {
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.25;
	}

	main :global(h2) {
		font-size: 1.125rem;
		font-weight: 700;
		line-height: 1.35;
	}

	footer {
		padding-block: 1rem;
		border-top: 1px solid var(--line);
		color: var(--muted);
		font-size: 0.75rem;
	}

	footer p {
		line-height: 1.5rem;
	}

	footer p + p {
		margin-top: 0.5rem;
	}

	@media (pointer: coarse) {
		footer a {
			display: inline-block;
			line-height: 2.75rem;
		}
	}

	@media (min-width: 40em) {
		.wordmark {
			font-size: 1.375rem;
		}

		main {
			padding-block: 3rem 6rem;
		}

		main :global(h1) {
			font-size: 2rem;
			line-height: 1.2;
		}
	}

	/* Paper is white. On the root, because the ground is painted by the body. */
	@media print {
		:global(:root:has(.read)) {
			--ground: Canvas;
			--panel: Canvas;
			--text: CanvasText;
			--muted: CanvasText;
			--signal: CanvasText;
			--site: CanvasText;
			--notice: CanvasText;
			--logo-invert: 1;
			color-scheme: light;
		}

		.read {
			display: block;
			max-width: none;
		}

		nav {
			display: none;
		}

		main {
			padding-block: 1rem;
		}
	}
</style>
