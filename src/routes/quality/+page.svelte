<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { REPO_URL } from '$app/env/public';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const { quality, reviews } = $derived(data);
	const FIELD_LABEL: Record<string, string> = {
		name: 'Name',
		operator: 'Operator',
		address: 'Address',
		city: 'City',
		capacityMw: 'Capacity (MW)',
		pue: 'PUE',
		yearBuilt: 'Year built',
		tier: 'Tier',
		technicalSpace: 'Technical space',
		description: 'Description',
		security: 'Security details',
		photos: 'Photos',
		website: 'Website',
		certifications: 'Certifications',
		datasheet: 'Datasheet'
	};
	const SOURCE_LABEL: Record<string, string> = {
		osm: 'OpenStreetMap',
		curated: "Operators' own pages",
		wikidata: 'Wikidata',
		peeringdb: 'PeeringDB',
		baxtel: 'Baxtel',
		datacentermap: 'Data Center Map',
		datacentreinfo: 'Data Centre Info'
	};
	const percent = (value: number, total: number) =>
		total === 0 ? '0%' : `${Math.round((value / total) * 100)}%`;
	const correction = `${REPO_URL}/issues/new?template=correction.yml`;
</script>

<Head
	title="Data quality · DCLASSIFIED"
	description="Coverage of capacities, descriptions, security details and source links in the dataset."
	path={resolve('/quality')}
/>

<Page>
	<h1>Data quality</h1>
	<div class="prose">
		<p>
			{count(quality.total)} active sites as of
			<time datetime={quality.generated}>{quality.generated}</time>. Coverage counts are fields with
			at least one public source. Unknown is never filled in by a guess.
			<a href={resolve('/sources')}>Claims and sources</a> counts individual claims.
		</p>
	</div>

	<section>
		<h2>Field coverage</h2>
		<table class="coverage">
			<thead>
				<tr>
					<th scope="col">Field</th>
					<th scope="col">Sites</th>
					<th scope="col">Share</th>
				</tr>
			</thead>
			<tbody>
				{#each
					Object.entries(quality.fields).toSorted(([, a], [, b]) => b - a) as [field, sites] (field)
				}
					<tr>
						<th scope="row">{FIELD_LABEL[field] ?? field}</th>
						<td>{count(sites)}</td>
						<td>{percent(sites, quality.total)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>

	<section>
		<h2>Sources in records</h2>
		<table class="coverage">
			<thead>
				<tr>
					<th scope="col">Source</th>
					<th scope="col">Sites</th>
					<th scope="col">Share</th>
				</tr>
			</thead>
			<tbody>
				{#each
					Object.entries(quality.sources).toSorted(([, a], [, b]) => b - a) as [
						source,
						sites
					] (source)
				}
					<tr>
						<th scope="row">{SOURCE_LABEL[source] ?? source}</th>
						<td>{count(sites)}</td>
						<td>{percent(sites, quality.total)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</section>

	<section>
		<h2>Uncertain pairs <span class="muted">{count(reviews.total)}</span></h2>
		<div class="prose">
			<p>
				These pairs were close enough to review, but not close enough to merge. They stay as two
				records until a source settles it.
			</p>
		</div>
		<ul class="reasons">
			{#each reviews.reasons as [reason, sites] (reason)}
				<li><span>{reason}</span><span>{count(sites)}</span></li>
			{/each}
		</ul>
		{#if reviews.sample.length > 0}
			<table class="pairs">
				<thead>
					<tr>
						<th scope="col">A</th>
						<th scope="col">B</th>
						<th scope="col">Distance</th>
						<th scope="col">Reason</th>
					</tr>
				</thead>
				<tbody>
					{#each reviews.sample as review (review)}
						<tr>
							<td>
								{#if review.aSlug}
									<a href={resolve('/dc/[slug]', { slug: review.aSlug })} data-sveltekit-reload>
										{review.a}
									</a>
								{:else}
									{review.a}
								{/if}
							</td>
							<td>
								{#if review.bSlug}
									<a href={resolve('/dc/[slug]', { slug: review.bSlug })} data-sveltekit-reload>
										{review.b}
									</a>
								{:else}
									{review.b}
								{/if}
							</td>
							<td>{Math.round(review.distanceM)} m</td>
							<td>{review.reason}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			{#if reviews.total > reviews.sample.length}
				<p class="note">
					Showing the first {count(reviews.sample.length)} of {count(reviews.total)} pairs. The full
					list is in
					<a href="https://github.com/hiiruki/dclassified/blob/main/data/review.json">
						data/review.json
					</a>.
				</p>
			{/if}
		{/if}
	</section>

	<section>
		<h2>Help close the gaps</h2>
		<div class="prose">
			<p>
				Send a correction or a missing public fact through the
				<a href={correction}>correction form</a>. Every claim needs a public source URL and the date
				it was read. The <a href={resolve('/changes')}>change log</a> shows what each refresh
				updates.
			</p>
		</div>
	</section>
</Page>

<style>
	.muted,
	.note {
		color: var(--muted);
		font-size: 0.75rem;
	}

	section {
		margin-top: 2.5rem;
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	.coverage,
	.pairs {
		border-collapse: collapse;
		width: 100%;
		max-width: 48rem;
		font-size: 0.8125rem;
	}

	.coverage th,
	.coverage td,
	.pairs th,
	.pairs td {
		padding: 0.375rem 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		text-align: left;
		vertical-align: top;
	}

	.pairs td {
		overflow-wrap: anywhere;
	}

	.coverage thead th,
	.pairs thead th {
		color: var(--muted);
		font-weight: 500;
	}

	.coverage td:last-child,
	.coverage td:nth-child(2) {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.reasons {
		list-style: none;
		max-width: 48rem;
		margin: 1rem 0;
	}

	.reasons li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding-block: 0.25rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}
</style>
