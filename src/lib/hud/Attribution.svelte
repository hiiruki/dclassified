<script lang="ts">
	import { REPO_URL } from '$app/env/public';
	import { resolve } from '$app/paths';

	let { version }: { version: string } = $props();
</script>

<footer class="panel">
	<a href="https://www.openstreetmap.org/copyright">
		© OpenStreetMap<span class="unseen">{' '}contributors</span>
	</a>
	<a href="https://openmaptiles.org/">© OpenMapTiles</a>
	<a href="https://openfreemap.org">OpenFreeMap</a>
	<a href={resolve('/about')} data-sveltekit-reload>About</a>
	<a class="version" href="{REPO_URL}/blob/main/CHANGELOG.md">
		v{version}<span class="unseen">, changelog</span>
	</a>
</footer>

<style>
	footer {
		grid-area: attribution;
		display: flex;
		flex-wrap: wrap;
		column-gap: 0.5rem;
		padding: 0 max(0.5rem, env(safe-area-inset-right)) env(safe-area-inset-bottom)
			max(0.5rem, env(safe-area-inset-left));
		border-width: 1px 0 0;
		font-size: 0.75rem;
		/* Keeps all of them on one line at 390px. */
		letter-spacing: -0.02em;
	}

	a {
		/* Holds the `unseen` text. */
		position: relative;
		line-height: 1.75rem;
	}

	a:hover {
		color: var(--text);
	}

	/* A phone has no room for it on the line. The about page has it too. */
	.version {
		display: none;
	}

	@media (pointer: coarse) {
		a {
			line-height: 2.75rem;
		}
	}

	@media (min-width: 40em) {
		footer {
			place-self: end;
			margin-left: 0.5rem;
			padding: 0 0.75rem;
			border-width: 1px;
			letter-spacing: normal;
		}

		.version {
			display: inline;
		}
	}
</style>
