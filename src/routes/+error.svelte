<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status} · DCLASSIFIED</title>
</svelte:head>

<main>
	<h1>{page.status === 404 ? 'No page at this address' : 'This page failed to load'}</h1>
	<a href={resolve('/')}>Open the map</a>
</main>

<style>
	main {
		padding: 24px;
		font-family: 'Sometype Mono', monospace;
	}

	h1 {
		margin: 0 0 8px;
		font-size: 18px;
	}

	a {
		display: inline-block;
		padding-block: 12px;
		color: var(--signal);
	}
</style>
