<script lang="ts">
	import { PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import type { Facility } from '#lib/data/schema.ts';
	import type { Site } from '#lib/data/sites.ts';
	import { correctionUrl, osmEditUrl } from '#lib/facility/correct.ts';
	import Facts from '#lib/facility/Facts.svelte';
	import Outline from '#lib/facility/Outline.svelte';
	import { placeData } from '#lib/facility/place.ts';
	import { groupSecurity } from '#lib/facility/security.ts';
	import { inCountry, whatItIs, whereItIs } from '#lib/facility/words.ts';
	import { count } from '#lib/hud/count.ts';
	import Glyph from '#lib/hud/Glyph.svelte';
	import { jsonLd } from '#lib/read/json-ld.ts';
	import Page from '#lib/read/Page.svelte';
	import External from '#lib/record/External.svelte';
	import { facts, osmLink, recordSources, sourceLabel } from '#lib/record/facts.ts';
	import Head from '#lib/seo/Head.svelte';
	import { NO_FILTER } from '#lib/state/filter.ts';
	import { linkTo } from '#lib/state/link.ts';
	import { REPO_URL, SITE_URL } from '$app/env/public';
	import { resolve } from '$app/paths';

	let { data } = $props();

	const { page, context } = $derived(data);
	const { facility, removed } = $derived(page);
	const logo = $derived(context.logo);
	const photos = $derived(facility?.photos ?? []);
	const photoSources = $derived([...new Set(photos.map((photo) => photo.source))]);
	const photoListing = $derived(
		photoSources.some((source) => new URL(source).hostname.includes('datacentermap.com'))
	);
	const securityGroups = $derived(groupSecurity(facility?.security?.[0]?.value ?? []));
	const sources = $derived(facility ? recordSources(facility) : []);
	const nearby = $derived(context.nearby);
	const path = $derived(resolve('/dc/[slug]', { slug: page.slug }));
	const url = $derived(new URL(path, SITE_URL).href);

	const siteOf = (record: Facility): Site => ({
		id: record.id,
		name: record.name[0]?.value ?? null,
		operator: record.operator[0]?.value ?? null,
		city: record.city[0]?.value ?? null,
		country: record.country,
		// The schema asks for at least one.
		status: (record.status[0] as Facility['status'][number]).value,
		precision: record.location.precision,
		position: record.location.position
	});

	const description = $derived.by(() => {
		if (context.merged) return `Merged on ${removed} into the record of ${context.merged.heading}.`;
		if (!facility) return 'The record of this site was withheld on request.';
		return removed
			? `${whatItIs(facility, true)} It left the list on ${removed}.`
			: `${whatItIs(facility, true)} ${whereItIs(facility)}`;
	});
</script>

<!-- Only a country that still has a site has a picture. -->
<Head
	title="{context.title} · DCLASSIFIED"
	{description}
	{path}
	country={removed ? undefined : facility?.country}
	image={facility && context.indexed ? `/og/${page.slug}.webp` : undefined}
	imageType="image/webp"
	imageAlt={facility && context.indexed ? `Record card for ${context.title}` : undefined}
	hidden={!context.indexed}
/>

<svelte:head>
	{#if facility && context.indexed}
		{@html jsonLd(placeData(facility, url))}
	{/if}
</svelte:head>

{#snippet heading()}
	<h1>
		<bdi>
			{#each context.heading.split(' ') as word, i (i)}
				{i ? ' ' : ''}{#if word.includes('-')}
					<span class="whole">{word}</span>
				{:else}
					{word}
				{/if}
			{/each}
		</bdi>
	</h1>
{/snippet}

{#snippet more()}
	{#if context.operator || context.country || context.campus || context.city}
		<section>
			<h2>More sites</h2>
			<ul>
				{#if context.operator}
					{const { name, sites } = $derived(context.operator)}
					<li>
						<a href={linkTo(resolve('/list'), { filter: { ...NO_FILTER, operator: name } })}>
							{count(sites)}
							{sites === 1 ? 'site' : 'sites'} of <bdi>{name}</bdi>
						</a>
					</li>
					{#if context.operator?.slug}
						<li>
							<a href={resolve('/operator/[slug]', { slug: context.operator.slug })}>
								Operator page for <bdi>{name}</bdi>
							</a>
						</li>
					{/if}
				{/if}
				{#if context.country}
					{const { code, sites } = $derived(context.country)}
					<li>
						<a href={linkTo(resolve('/list'), { filter: { ...NO_FILTER, country: code } })}>
							{count(sites)}
							{sites === 1 ? 'site' : 'sites'} in {inCountry(code)}
						</a>
					</li>
					<li>
						<a href={resolve('/country/[code]', { code: code.toLowerCase() })}>
							Country page for {inCountry(code)}
						</a>
					</li>
				{/if}
				{#if context.city}
					{const { name, slug, sites, country } = $derived(context.city)}
					<li>
						<a href={resolve('/city/[country]/[slug]', { country, slug })}>
							City page for <bdi>{name}</bdi> ({count(sites)} {sites === 1 ? 'site' : 'sites'})
						</a>
					</li>
				{/if}
				{#if context.campus}
					{const { slug, sites } = $derived(context.campus)}
					<li>
						<a href={resolve('/campus/[slug]', { slug })}>
							{count(sites)} sites at this address or building
						</a>
					</li>
				{/if}
			</ul>
		</section>
	{/if}
{/snippet}

<Page>
	{#if context.merged}
		{@render heading()}
		<div class="notice prose">
			<p><strong>Merged with another record.</strong></p>
			<p>
				Two records turned out to be one site. Since <time datetime={removed}>{removed}</time> it is
				listed as
				<a href={resolve('/dc/[slug]', { slug: context.merged.slug })}>
					<bdi>{context.merged.heading}</bdi>
				</a>.
			</p>
		</div>
	{:else if !facility}
		<h1>{context.heading}</h1>
		<div class="notice prose">
			<p>
				The record of this site was withheld on request. It is no longer on the map, in the list or
				in the published data.
			</p>
			<p><a href="{resolve('/about')}#corrections">How records are corrected and removed</a></p>
		</div>
	{:else}
		{const site = $derived(siteOf(facility))}
		{const osm = $derived(osmLink(facility))}
		{const osmEdit = $derived(removed ? null : osmEditUrl(facility))}
		<div class="layout">
			<div class="intro">
				{@render heading()}
				{#if removed}
					<div class="notice prose">
						<p><strong>No longer listed.</strong></p>
						<p>
							This site left the map and the list on
							<time datetime={removed}>{removed}</time>. Either no source has it anymore, or it is
							now listed in another way, such as by its separate buildings. What follows is the last
							known record, not the present state.
						</p>
					</div>
				{:else}
					<p class="state">
						<Glyph precision={site.precision} status={site.status} />
						{STATUS_LABEL[site.status]}. {PRECISION_LABEL[site.precision]} precision. Site
						{page.id}.
					</p>
				{/if}
				<div class="prose">
					<p>{whatItIs(facility)}</p>
					{#if !removed}
						<p>{whereItIs(facility)}</p>
					{/if}
				</div>
				{#if !removed}
					<p class="actions">
						<a href={linkTo(resolve('/'), { lock: page.id })}>Open on the map</a>
						<a href="{resolve('/compare')}?sites={page.slug}">Compare</a>
						{#if osm}
							<External href={osm}>OpenStreetMap</External>
						{/if}
					</p>
				{/if}
			</div>
			{#if facility.footprint}
				<section class="outline">
					<h2>{removed ? 'Last known outline' : 'Building outline'}</h2>
					<Outline footprint={facility.footprint} status={site.status} />
				</section>
			{/if}
			<div class="rest">
				{#if photos.length > 0}
					<figure class="photos" id="photos">
						<div class="shots">
							{#each photos as photo, i (photo.value)}
								<a
									class="shot"
									href={`#photo-${i + 1}`}
									aria-label={`Enlarge photograph ${i + 1} of ${photos.length}`}
								>
									<img
										src={photo.value}
										width={context.photoSizes[photo.value]?.[0]}
										height={context.photoSizes[photo.value]?.[1]}
										alt={`Photograph of ${context.heading}${photos.length > 1 ? `, image ${i + 1} of ${photos.length}` : ''}`}
										loading="lazy"
										decoding="async"
									/>
								</a>
							{/each}
						</div>
						<figcaption>
							{photos.length === 1 ? 'Photo' : 'Photos'} from
							{#each photoSources as source, i (source)}
								{i ? ', ' : ' '}<External href={source}>{sourceLabel(source)}</External>
							{/each}
							{#if photoListing}
								. A listing image may not show this building.
							{/if}
						</figcaption>
					</figure>
				{/if}
				<section>
					<h2>{removed ? 'Last known record' : 'Public record'}</h2>
					{#if logo}
						<figure class="logo">
							<img
								src={logo.path}
								width={logo.width}
								height={logo.height}
								alt="Logo of {facility.operator[0]?.value ?? 'the operator'}"
								loading="lazy"
								decoding="async"
							/>
							<figcaption>
								Operator logo from
								<External href={logo.source}>{sourceLabel(logo.source)}</External>
							</figcaption>
						</figure>
					{/if}
					<Facts rows={facts(site, facility)} />
				</section>
				{#if securityGroups.length > 0}
					<section>
						<h2>Security details</h2>
						<div class="security">
							{#each securityGroups as { group, items } (group)}
								<div>
									<h3 class="label">{group}</h3>
									<ul>
										{#each items as item (item)}
											<li>{item}</li>
										{/each}
									</ul>
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if context.changes.length > 0}
					<section>
						<h2>Changes</h2>
						<ol class="changes">
							{#each context.changes as change (change)}
								<li>
									<time datetime={change.date}>{change.date}</time>
									<span>
										{change.kind === 'changed'
											? `Changed: ${(change.fields ?? []).join(', ')}`
											: change.kind}
									</span>
								</li>
							{/each}
						</ol>
					</section>
				{/if}
				{#if sources.length > 0}
					<section>
						<h2>Sources</h2>
						<ul class="sources">
							{#each sources as source (source)}
								<li><External href={source}>{sourceLabel(source)}</External></li>
							{/each}
						</ul>
					</section>
				{/if}
				{#if nearby.length > 0}
					<section>
						<h2>Nearby sites</h2>
						<ul class="nearby">
							{#each nearby as { facility: other, meters, relation } (other.id)}
								<li>
									<a href={resolve('/dc/[slug]', { slug: other.slug })} data-sveltekit-reload>
										{other.name[0]?.value ?? other.operator[0]?.value ?? 'Unnamed site'}
									</a>
									<span class="muted">
										{relation}{meters > 0
											? ` · ${meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`}`
											: ''}
									</span>
								</li>
							{/each}
						</ul>
					</section>
				{/if}
				<section>
					<h2>Something wrong or missing?</h2>
					<p class="actions">
						{#if osmEdit}
							<External href={osmEdit}>Edit OpenStreetMap</External>
						{/if}
						<External href={correctionUrl(REPO_URL, context.heading, url)}>
							Report a correction
						</External>
					</p>
				</section>
				{@render more()}
			</div>
		</div>
		{#if photos.length > 0}
			{#each photos as photo, i (photo.value)}
				<div
					class="lightbox"
					id={`photo-${i + 1}`}
					role="dialog"
					aria-modal="true"
					aria-label={`Photograph ${i + 1} of ${photos.length}`}
				>
					<div class="frame">
						<a class="close" href="#photos">Close photograph</a>
						<img
							src={photo.value}
							alt={`Photograph of ${context.heading}${photos.length > 1 ? `, image ${i + 1} of ${photos.length}` : ''}`}
							decoding="async"
						/>
						<p class="credit">
							Photo from
							<External href={photo.source}>{sourceLabel(photo.source)}</External>
						</p>
					</div>
				</div>
			{/each}
		{/if}
	{/if}
</Page>

<style>
	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 2.5rem;
	}

	.layout > * {
		min-width: 0;
	}

	h1 + :global(*) {
		margin-top: 1rem;
	}

	/* A code such as "ap-southeast-3" breaks at a hyphen only when a line cannot hold it. */
	.whole {
		display: inline-block;
	}

	.state {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.prose {
		margin-top: 1.5rem;
	}

	.prose p + p {
		margin-top: 0.75rem;
	}

	.notice {
		padding: 1rem;
		border: 1px solid var(--line);
	}

	.notice strong {
		color: var(--notice);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1.5rem;
	}

	h2 + .actions {
		margin-top: 0;
	}

	.actions :global(a) {
		display: grid;
		place-items: center;
		min-height: 2.75rem;
		padding: 0.25rem 1rem;
		border: 1px solid var(--line);
		text-decoration: none;
		transition:
			background-color 150ms,
			color 150ms;
	}

	/* A tapped link would stay lit. */
	@media (hover: hover) {
		.actions :global(a:hover) {
			background: var(--signal);
			color: var(--ground);
		}
	}

	.actions :global(a:active) {
		background: var(--text);
		color: var(--ground);
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	section + section {
		margin-top: 2.5rem;
	}

	.photos {
		margin: 0 0 2.5rem;
	}

	.shot {
		display: block;
	}

	.lightbox {
		display: none;
		position: fixed;
		inset: 0;
		z-index: 20;
		place-items: center;
		padding: max(1rem, env(safe-area-inset-top)) max(1rem, env(safe-area-inset-right))
			max(1rem, env(safe-area-inset-bottom)) max(1rem, env(safe-area-inset-left));
		background: color-mix(in srgb, var(--ground) 94%, transparent);
	}

	.lightbox:target {
		display: grid;
	}

	.lightbox .frame {
		display: grid;
		gap: 0.5rem;
		max-width: min(92vw, 70rem);
	}

	.lightbox img {
		display: block;
		max-width: 100%;
		max-height: 78dvh;
		width: auto;
		height: auto;
		margin-inline: auto;
		border: 1px solid var(--line);
		background: var(--panel);
	}

	.lightbox .close {
		justify-self: end;
		display: inline-flex;
		align-items: center;
		min-height: 2.75rem;
		padding-inline: 1rem;
		border: 1px solid var(--line);
		text-decoration: none;
	}

	.lightbox .credit {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.photos .shots {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: 0.75rem;
	}

	.photos img {
		display: block;
		width: 100%;
		height: auto;
		border: 1px solid var(--line);
	}

	.photos figcaption {
		margin-top: 0.5rem;
		color: var(--muted);
		font-size: 0.875rem;
	}

	.logo {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 0 0 0.75rem;
	}

	.logo img {
		display: block;
		max-width: 8rem;
		max-height: 2.5rem;
		width: auto;
		height: auto;
		padding: 0.375rem;
		border: 1px solid var(--line);
		background: var(--text);
		object-fit: contain;
	}

	.logo figcaption {
		color: var(--muted);
		font-size: 0.75rem;
	}

	li :global(a) {
		display: inline-block;
		padding-block: 0.375rem;
	}

	@media (pointer: coarse) {
		li :global(a) {
			padding-block: 0.75rem;
		}
	}

	@media (min-width: 60em) {
		.layout {
			grid-template:
				'intro outline' auto
				'rest outline' 1fr / minmax(0, 1fr) 22rem;
			column-gap: 4rem;
		}

		.intro {
			grid-area: intro;
		}

		.outline {
			grid-area: outline;
		}

		.rest {
			grid-area: rest;
		}
	}

	.muted {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.security {
		display: grid;
		gap: 0.75rem;
	}

	.security h3 {
		margin-bottom: 0.25rem;
		color: var(--muted);
	}

	.security ul,
	.sources,
	.nearby {
		padding-left: 1.25rem;
	}

	.security li,
	.sources li,
	.nearby li {
		padding-block: 0.2rem;
	}

	.sources,
	.nearby {
		list-style: square;
	}

	.nearby li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 0.75rem;
	}

	.nearby a {
		overflow-wrap: anywhere;
	}

	.changes {
		list-style: none;
	}

	.changes li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 0.75rem;
		padding-block: 0.25rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	.changes time {
		color: var(--muted);
		font-size: 0.75rem;
	}

	@media print {
		.layout {
			display: block;
		}

		.actions,
		.lightbox {
			display: none;
		}

		section,
		figure,
		li {
			break-inside: avoid;
		}

		.photos img {
			max-height: 60vh;
			width: auto;
		}
	}
</style>
