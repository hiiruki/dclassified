<script module lang="ts">
	/** Records opened since the page loaded. Their values no longer start covered. */
	const declassified = new Set<number>();

	/** The last of the eleven rows is uncovered after 600 ms. */
	const STEP = 40;
	const WIPE = 200;
	/** How late the last bar starts: the wipe ends 700 ms after the record opened. */
	const MAX_WIPE = 500;

	/** The record stands beside the map and is always open. The styles repeat this query. */
	const WIDE = '(min-width: 60em), (min-width: 48em) and (max-height: 40em)';
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import { countryName, STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Logo, loadLogos } from '#lib/data/logos.ts';
	import type { Facility } from '#lib/data/schema.ts';
	import { type Site, siteTitle } from '#lib/data/sites.ts';
	import { correctionUrl, osmEditUrl } from '#lib/facility/correct.ts';
	import { REPO_URL, SITE_URL } from '$app/env/public';
	import { asset, resolve } from '$app/paths';
	import External from './External.svelte';
	import { coordinates, facts, osmLink, pointLabel, sourceLabel, vagueness } from './facts.ts';
	import Sheet from './Sheet.svelte';

	interface Props {
		site: Site;
		facility: Promise<Facility>;
		/** Null: this site has no orbit. */
		orbiting: boolean | null;
		onorbit(on: boolean): void;
		onrelease(): void;
		/** Load the record again. */
		onretry(): void;
		/** The address of this page, with the camera as it is right now. */
		link?(): string;
		/** The list this site was picked from. */
		back?: { count: number; onback(): void } | null;
	}
	let {
		site,
		facility,
		orbiting,
		onorbit,
		onrelease,
		onretry,
		link = () => location.href,
		back = null
	}: Props = $props();

	const id = $props.id();

	let record = $state.raw<Facility | null>(null);
	let failed = $state(false);
	const operatorName = $derived(record?.operator[0]?.value ?? site.operator);
	let logo = $state<Logo | null>(null);
	$effect(() => {
		const name = operatorName;
		if (!name) {
			logo = null;
			return;
		}
		let current = true;
		const url = new URL(asset('data/logos.json'), location.href).href;
		loadLogos(url).then(
			(map) => {
				if (current) logo = map[name] ?? null;
			},
			() => {
				if (current) logo = null;
			}
		);
		return () => {
			current = false;
		};
	});
	$effect(() => {
		let current = true;
		failed = false;
		facility.then(
			(loaded) => {
				if (current) record = loaded;
			},
			() => {
				if (current) failed = true;
			}
		);
		return () => {
			current = false;
		};
	});

	const vague = $derived(
		site.precision === 'city' && record?.address[0]
			? 'City-level location. Exact position not on record.'
			: vagueness(site.precision)
	);
	const rows = $derived(facts(site, record));
	const point = $derived(pointLabel(site.precision, record?.location.source));
	const osm = $derived(record && osmLink(record));
	const page = $derived(record && resolve('/dc/[slug]', { slug: record.slug }));
	const osmEdit = $derived(record && osmEditUrl(record));
	const place = $derived(
		[record?.city[0]?.value, countryName(site.country)].filter(Boolean).join(', ')
	);

	/** Only matters on narrow screens; wide ones always show everything. */
	let open = $state(false);
	/** When the bars started to wipe. Null while nobody can see them, or has seen them before. */
	let started = $state<number | null>(null);

	function declassify() {
		if (declassified.has(site.id)) return;
		declassified.add(site.id);
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		started = performance.now();
	}
	onMount(() => {
		if (matchMedia(WIDE).matches) declassify();
	});

	const wiped = new WeakSet<Element>();
	/** Values that arrive with the record join the running sequence. Later ones do not wait. */
	const bar = (position: number) => (value: HTMLElement) => {
		if (started === null || wiped.has(value)) return;
		wiped.add(value);
		value.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
			pseudoElement: '::after',
			duration: WIPE,
			// The last rows share a delay so the whole wipe still ends in MAX_WIPE.
			delay: Math.max(0, Math.min(position * STEP, MAX_WIPE) - (performance.now() - started)),
			easing: 'ease-out',
			fill: 'backwards'
		});
	};

	let message = $state('');
	async function copy(what: 'Link' | typeof point, text: string) {
		message = '';
		try {
			await navigator.clipboard.writeText(text);
			// The site has a page with an address of its own, so say which one this is.
			message = what === 'Link' ? 'Link to this view copied.' : `${what} copied.`;
		} catch {
			message =
				what === 'Link'
					? 'The browser refused. Copy the link from the address bar.'
					: `The browser refused. Select the ${what.toLowerCase()} below.`;
		}
	}
</script>

{#snippet orbit(look: string)}
	<button type="button" class={look} onclick={() => onorbit(!orbiting)}>
		{orbiting ? 'Pause orbit' : 'Start orbit'}
	</button>
{/snippet}

{#snippet cited(label: string, source: { url: string })}
	<span class="source">
		<External href={source.url} about="{label}, source">{sourceLabel(source.url)}</External>
	</span>
{/snippet}

<Sheet
	heading="{vague ? 'Marked' : 'Locked'}: {siteTitle(site)}"
	target={vague ? 'marked' : 'locked'}
	closeLabel="Release"
	onclose={onrelease}
>
	{#if back}
		<button type="button" class="back" onclick={back.onback}>
			<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M8 2 4 6l4 4" /></svg>
			Back to {back.count} sites
		</button>
	{/if}
	<div class={['summary', vague && 'vague']}>
		<p class={{ label: vague }}>{vague ?? `${STATUS_LABEL[site.status]}. ${place}.`}</p>
		<!-- An orbit starts by itself, so its button must not hide in the closed record. -->
		{#if orbiting !== null}
			{@render orbit('orbit')}
		{/if}
		<button
			type="button"
			class="toggle"
			aria-expanded={open}
			aria-controls="{id}-body"
			onclick={() => {
				open = !open;
				if (open) declassify();
			}}
		>
			Record
			<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 8 4-4 4 4" /></svg>
		</button>
	</div>
	<div id="{id}-body" class={['body', open && 'open']}>
		<div class="actions">
			{#if orbiting !== null}
				{@render orbit('action orbit')}
			{/if}
			<a class="action" href="{resolve('/compare')}?sites={record?.slug ?? site.id}"> Compare </a>
			<button type="button" class="action" onclick={() => copy('Link', link())}>Copy link</button>
			<button
				type="button"
				class="action"
				onclick={() => copy(point, coordinates(site.position, site.precision).decimal)}
			>
				Copy {point.toLowerCase()}
			</button>
			{#if osm}
				<span class="action"><External href={osm}>OpenStreetMap</External></span>
			{:else if !vague && !record && !failed}
				<!-- Its place, so that the other buttons do not move when the record arrives. -->
				<button type="button" class="action pending" disabled>OpenStreetMap</button>
			{/if}
			<p role="status">{message}</p>
		</div>
		<div class="facts">
			{#if record?.kind === 'region'}
				<p class="note">
					A cloud region, not one data center. Its buildings are not on record here.
				</p>
			{/if}
			<div role="status">
				{#if failed}
					<div class="failure">
						<p><strong class="label">Record did not load.</strong></p>
						<p>Below is what the map knows, without sources.</p>
						<button type="button" class="action" onclick={onretry}>Try again</button>
					</div>
				{/if}
			</div>
			{#if logo}
				<figure class="operator-logo">
					<img
						src={logo.path}
						alt="Logo of {operatorName ?? 'the operator'}"
						loading="lazy"
						decoding="async"
					>
					<figcaption>
						Logo from <External href={logo.source}>{sourceLabel(logo.source)}</External>
					</figcaption>
				</figure>
			{/if}
			<dl aria-busy={!record && !failed}>
				{#each rows as row, position (row.label)}
					{#if !('missing' in row)}
						<div>
							<dt class="label">{row.label}</dt>
							<dd>
								<div class="claim">
									{#if row.items?.length}
										<ul class="value items" {@attach bar(position)}>
											{#each row.items as item (item)}
												<li>{item}</li>
											{/each}
										</ul>
									{:else}
										<span class={['value', row.href && 'web']} {@attach bar(position)}>
											{#if row.href}
												<External href={row.href}>{row.text}</External>
											{:else}
												{row.text}
											{/if}
										</span>
									{/if}
									{#each row.sources as source (source.url)}
										{@render cited(row.label, source)}
									{:else}
										{#if !record && !failed}
											<!-- Keeps the rows in place when the sources arrive. -->
											<span class="source pending"></span>
										{/if}
									{/each}
								</div>
								{#if row.others.length}
									<details>
										<summary>
											{row.others.length}
											other {row.others.length === 1 ? 'claim' : 'claims'}
											<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 4 4 4 4-4" /></svg>
										</summary>
										<ul>
											{#each row.others as other (other)}
												<li class="claim">
													<span class={['value', other.href && 'web']}>
														{#if other.href}
															<External href={other.href}>{other.text}</External>
														{:else}
															{other.text}
														{/if}
													</span>
													{#each other.sources as source (source.url)}
														{@render cited(row.label, source)}
													{/each}
												</li>
											{/each}
										</ul>
									</details>
								{/if}
							</dd>
						</div>
					{:else if row.missing === 'none'}
						<div>
							<dt class="label">{row.label}</dt>
							<dd class="label">No public record</dd>
						</div>
					{:else if !failed}
						<div>
							<dt class="label">{row.label}</dt>
							<dd class="loading">Loading</dd>
						</div>
					{/if}
				{/each}
			</dl>
			{#if page}
				<!-- At the end: it arrives late, and one reads the facts before one corrects them. -->
				<div class="after">
					<a class="action" href={page} data-sveltekit-reload>Page of this site</a>
					<p>Something wrong or missing?</p>
					{#if osmEdit}
						<span class="action"><External href={osmEdit}>Edit OpenStreetMap</External></span>
					{/if}
					<span class="action">
						<External href={correctionUrl(REPO_URL, siteTitle(site), new URL(page, SITE_URL).href)}>
							Report a correction
						</External>
					</span>
				</div>
			{/if}
		</div>
	</div>
</Sheet>

<style>
	.summary,
	.facts,
	.actions {
		padding-inline: max(1rem, env(safe-area-inset-left)) max(1rem, env(safe-area-inset-right));
	}

	.summary {
		display: flex;
		align-items: center;
		gap: 1rem;
	}

	.summary p {
		flex: 1;
		min-width: 0;
		/* Two lines are no taller than the buttons, so the city may arrive late. */
		padding-block: 0.125rem;
		overflow-wrap: anywhere;
	}

	.back,
	.summary button {
		display: flex;
		flex: none;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding: 0;
		border: 0;
		color: var(--signal);
		cursor: pointer;
	}

	.back {
		width: 100%;
		padding-inline: max(1rem, env(safe-area-inset-left)) max(1rem, env(safe-area-inset-right));
		border-bottom: 1px solid var(--line);
	}

	.actions .orbit {
		display: none;
	}

	svg {
		width: 0.75rem;
		height: 0.75rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		transition: rotate 150ms;
	}

	:is([aria-expanded='true'], [open] > summary) svg {
		rotate: 180deg;
	}

	.body:not(.open) {
		display: none;
	}

	.note {
		padding-bottom: 0.75rem;
	}

	.failure {
		display: grid;
		gap: 0.25rem;
		justify-items: start;
		padding-bottom: 0.75rem;
	}

	.failure strong {
		color: var(--fault);
	}

	.operator-logo {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 0 0 0.75rem;
	}

	.operator-logo img {
		display: block;
		max-width: 7rem;
		max-height: 2.25rem;
		width: auto;
		height: auto;
		padding: 0.25rem;
		border: 1px solid var(--line);
		background: var(--text);
		object-fit: contain;
	}

	.operator-logo figcaption {
		color: var(--muted);
		font-size: 0.75rem;
	}

	dl > div {
		display: grid;
		grid-template-columns: 6.5rem minmax(0, 1fr);
		align-items: baseline;
		column-gap: 0.5rem;
		padding-block: 0.25rem;
	}

	dt,
	dd.label,
	.loading {
		color: var(--muted);
	}

	/* The source stands beside the value, or below it when both do not fit. */
	.claim {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 1rem;
	}

	/* As wide as the text, so the bar is too. */
	.value {
		position: relative;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.value::after {
		position: absolute;
		inset: 0;
		background: var(--line);
		content: '';
		pointer-events: none;
		transform: scaleX(0);
		transform-origin: right;
	}

	.source {
		min-width: 0;
		font-size: 0.75rem;
		line-height: 1.5rem;
		overflow-wrap: anywhere;
	}

	/* An inline link reacts on the height of its letters only. */
	:is(.source, .web) :global(a) {
		display: block;
		width: fit-content;
	}

	/* About as wide as a source. */
	.source.pending {
		width: 7rem;
		height: 1.5rem;
	}

	.action.pending {
		visibility: hidden;
	}

	summary {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		width: fit-content;
		font-size: 0.75rem;
		line-height: 1.5rem;
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:hover {
		color: var(--signal);
	}

	li {
		padding-top: 0.25rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		padding-top: 0.25rem;
	}

	.facts {
		padding-bottom: 0.75rem;
	}

	.after {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.75rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--line);
	}

	.after p,
	.after > a {
		flex-basis: 100%;
	}

	.after p {
		margin-top: 0.25rem;
	}

	.action {
		flex: 1 1 auto;
	}

	.action:not(span),
	.action :global(a) {
		display: grid;
		place-items: center;
		min-height: 2.25rem;
		padding: 0.25rem 0.375rem;
		border: 1px solid var(--line);
		color: var(--signal);
		text-align: center;
		text-decoration: none;
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	/* A tapped button would stay lit. */
	@media (hover: hover) {
		.action:not(span):hover,
		.action :global(a:hover) {
			background: var(--signal);
			color: var(--ground);
		}
	}

	.action:not(span):active,
	.action :global(a:active) {
		background: var(--text);
		color: var(--ground);
	}

	/* The empty line separates the facts, so a message moves nothing. */
	.actions p {
		flex-basis: 100%;
		grid-column: 1 / -1;
		min-height: 1.5rem;
	}

	@media (pointer: coarse) {
		.source,
		summary {
			line-height: 2.75rem;
		}

		.action:not(span),
		.action :global(a) {
			min-height: 2.75rem;
		}

		.source.pending {
			height: 2.75rem;
		}

		.web :global(a) {
			padding-block: 0.75rem;
		}

		.web::after {
			inset-block: 0.75rem;
		}
	}

	@media (min-width: 60em), (min-width: 48em) and (max-height: 40em) {
		.summary {
			padding-top: 0.5rem;
		}

		.summary:not(.vague),
		.summary button {
			display: none;
		}

		.actions .orbit {
			display: grid;
		}

		.body:not(.open) {
			display: block;
		}

		.actions {
			display: grid;
			grid-template-columns: 1fr 1fr;
			padding-top: 0.75rem;
		}
	}
</style>
