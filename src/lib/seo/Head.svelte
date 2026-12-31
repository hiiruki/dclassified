<script lang="ts">
	import { inCountry } from '#lib/facility/words.ts';
	import { SITE_URL } from '$app/env/public';

	interface Props {
		title: string;
		description: string;
		/** Of this page, as `resolve` gives it. */
		path: string;
		/** Code of the country on the preview image. Without one it shows the world. */
		country?: string;
		/** Address of a picture specific to this page, instead of the map of its country. */
		image?: string;
		imageType?: 'image/png' | 'image/webp';
		imageAlt?: string;
		/** Kept out of search engines. */
		hidden?: boolean;
	}
	let {
		title,
		description,
		path,
		country,
		image,
		imageType = 'image/png',
		imageAlt,
		hidden = false
	}: Props = $props();

	const url = $derived(new URL(path, SITE_URL).href);
	const picture = $derived(
		image
			? new URL(image, SITE_URL).href
			: new URL(`/social/${country ?? 'default'}.png`, SITE_URL).href
	);
	const alt = $derived(
		imageAlt ?? `Map of data centers in ${country ? inCountry(country) : 'the world'}`
	);
</script>

<svelte:head>
	<title>{title}</title>
	<meta name="description" content={description} />
	{#if hidden}
		<meta name="robots" content="noindex" />
	{:else}
		<link rel="canonical" href={url} />
	{/if}
	<meta property="og:type" content="website" />
	<meta property="og:site_name" content="DCLASSIFIED" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={url} />
	<meta property="og:image" content={picture} />
	<meta property="og:image:type" content={imageType} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	<meta property="og:image:alt" content={alt} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:image" content={picture} />
	<meta name="twitter:image:alt" content={alt} />
	<link
		rel="alternate"
		type="application/atom+xml"
		title="DCLASSIFIED dataset changes"
		href={new URL('/changes.xml', SITE_URL).href}
	/>
</svelte:head>
