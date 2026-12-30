<script lang="ts">
	import '#lib/styles/tokens.css';
	import '#lib/styles/fonts.css';
	import '#lib/styles/base.css';
	import bodyFont from '@fontsource/b612/files/b612-latin-400-normal.woff2?url';
	import hudFont from '@fontsource/sometype-mono/files/sometype-mono-latin-500-normal.woff2?url';
	import headingFont from '@fontsource/sometype-mono/files/sometype-mono-latin-700-normal.woff2?url';
	import { asset } from '$app/paths';

	let { children } = $props();
</script>

<svelte:head>
	<link rel="preload" href={hudFont} as="font" type="font/woff2" crossorigin="anonymous">
	<link rel="preload" href={headingFont} as="font" type="font/woff2" crossorigin="anonymous">
	<link rel="preload" href={bodyFont} as="font" type="font/woff2" crossorigin="anonymous">
	<link rel="icon" href={asset('favicon.svg')} type="image/svg+xml">
	<link rel="apple-touch-icon" href={asset('apple-touch-icon.png')}>
	<link rel="manifest" href={asset('manifest.webmanifest')}>
</svelte:head>

{@render children()}
