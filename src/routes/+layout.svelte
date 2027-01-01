<script lang="ts">
	import { onMount } from 'svelte';
	import '#lib/styles/tokens.css';
	import '#lib/styles/fonts.css';
	import '#lib/styles/base.css';
	import { loadLogos } from '#lib/data/logos.ts';
	import hudFont from '@fontsource/sometype-mono/files/sometype-mono-latin-500-normal.woff2?url';
	import { asset } from '$app/paths';

	let { children } = $props();

	onMount(() => {
		loadLogos(new URL(asset('data/logos.json'), location.href).href).catch(() => {});
	});
</script>

<svelte:head>
	<link rel="preload" href={hudFont} as="font" type="font/woff2" crossorigin="anonymous" />
	<link rel="icon" href={asset('favicon.svg')} type="image/svg+xml" />
	<link rel="apple-touch-icon" href={asset('apple-touch-icon.png')} />
	<link rel="manifest" href={asset('manifest.webmanifest')} />
</svelte:head>

{@render children()}
