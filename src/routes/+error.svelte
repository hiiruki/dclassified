<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import drawing from '#lib/read/missing.svg?url&no-inline';

	const missing = $derived(page.status === 404);
</script>

<svelte:head>
	<title>{page.status} · DCLASSIFIED</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="error">
	<header>
		<a href={resolve('/')}>
			<img src={asset('favicon.svg')} width="24" height="24" alt="" />
			DCLASSIFIED
		</a>
		<span>HTTP {page.status}</span>
	</header>
	<main>
		{#if missing}
			<svg class="plan" viewBox="0 0 900 380" aria-hidden="true">
				<use href="{drawing}#plan" />
			</svg>
		{/if}
		<h1>{missing ? 'No page at this address' : 'This page failed to load'}</h1>
		<p dir="ltr">{page.url.pathname}</p>
		<nav aria-label="Find a data center">
			<a href={resolve('/')}>
				<svg viewBox="0 0 20 20" aria-hidden="true">
					<path d="M2 5l5-3 6 3 5-3v13l-5 3-6-3-5 3zM7 2v13m6-10v13" />
				</svg>
				Open the map
			</a>
			<a href={resolve('/list')}>
				<svg viewBox="0 0 20 20" aria-hidden="true">
					<path d="M2 4h3m3 0h10M2 10h3m3 0h10M2 16h3m3 0h10" />
				</svg>
				Browse sites
			</a>
		</nav>
	</main>
</div>

<style>
	.error {
		display: grid;
		grid-template-rows: auto 1fr;
		grid-template-columns: minmax(0, 1fr);
		max-width: 70rem;
		min-height: 100svh;
		margin: auto;
		padding: env(safe-area-inset-top) max(1rem, env(safe-area-inset-right))
			env(safe-area-inset-bottom) max(1rem, env(safe-area-inset-left));
	}

	header,
	a,
	nav {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	header {
		justify-content: space-between;
		flex-wrap: wrap;
		padding-block: 0.5rem;
		border-bottom: 1px solid var(--line);
		color: var(--fault);
	}

	a {
		justify-content: center;
		min-height: 2.75rem;
		font-weight: 700;
		text-decoration: none;
	}

	header a {
		color: var(--text);
		font-size: 1.125rem;
		letter-spacing: 0.08em;
	}

	header a:hover {
		color: var(--signal);
	}

	main {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		padding-block: 2rem max(3rem, 9svh);
		text-align: center;
	}

	.plan {
		width: min(100%, 52rem, 105svh);
		margin-bottom: clamp(1.25rem, 4svh, 3rem);
		background-image: radial-gradient(var(--mass) 0.8px, transparent 1px);
		background-size: 16px 16px;
		background-position: center;
	}

	h1 {
		font-size: clamp(1.5rem, 4vw, 2rem);
		line-height: 1.2;
	}

	p {
		overflow: hidden;
		max-width: min(100%, 60ch);
		margin-top: 0.75rem;
		color: var(--muted);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	nav {
		flex-wrap: wrap;
		justify-content: center;
		margin-top: 2rem;
	}

	nav a {
		padding: 0.625rem 1rem;
		border: 1px solid var(--line);
	}

	nav svg {
		width: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	nav a:first-child {
		border-color: var(--signal);
		background: var(--signal);
		color: var(--ground);
	}

	nav a:hover {
		border-color: var(--text);
		background: var(--text);
		color: var(--ground);
	}

	@media (max-height: 31rem) {
		main {
			padding-block: 0.75rem;
		}

		.plan {
			width: min(100%, 76svh);
			margin-bottom: 0.5rem;
		}

		h1 {
			font-size: 1.5rem;
		}

		nav {
			margin-top: 1rem;
		}
	}

	@media (max-width: 23rem) {
		nav,
		nav a {
			width: 100%;
		}
	}
</style>
