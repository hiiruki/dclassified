<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import External from '#lib/record/External.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const stats = $derived(data.stats);
	const domains = $derived(stats.domains.slice(0, 25));
	const description = $derived(
		`Source claims across ${count(stats.total)} active sites: claims by source, field and cited domain, with access dates.`
	);
</script>

<Head title="Sources and provenance · DCLASSIFIED" {description} path={resolve('/sources')} />

<Page>
	<h1>Sources and provenance</h1>
	<div class="prose">
		<p>
			A claim is one published fact with its source URL and access date. When sources disagree, the
			dataset keeps both claims. This page counts what the public record cites, as of
			<time datetime={stats.generated}>{stats.generated}</time>.
		</p>
		<p>
			See also <a href={resolve('/quality')}>data quality</a> for coverage by field and source, and
			<a href={resolve('/stats')}>dataset statistics</a> for coverage and published facts.
		</p>
	</div>

	<dl class="figures">
		<div>
			<dt>Active sites</dt>
			<dd class="figure">{count(stats.total)}</dd>
		</div>
		<div>
			<dt>Claims</dt>
			<dd class="figure">{count(stats.totalClaims)}</dd>
		</div>
		<div>
			<dt>Fields on record</dt>
			<dd class="figure">{count(stats.fieldsTracked)}</dd>
		</div>
		<div>
			<dt>Cited domains</dt>
			<dd class="figure">{count(stats.domainCount)}</dd>
		</div>
		<div>
			<dt>Sites with multiple claims</dt>
			<dd class="figure">{count(stats.multiClaimSites)}</dd>
		</div>
	</dl>

	<section>
		<h2>Claims by source</h2>
		<ul class="rows">
			{#each stats.families as family (family.key)}
				<li>
					<span class="name">{family.label}</span>
					<span class="numbers">
						{count(family.claims)} claims · {count(family.sites)} sites ·
						{count(family.fields)} fields
					</span>
					<span class="date">
						{#if family.latest}
							Latest access <time datetime={family.latest}>{family.latest}</time>
						{:else}
							No access date
						{/if}
					</span>
				</li>
			{/each}
		</ul>
		<p class="note">
			“Operators' own pages” includes facts published by operators themselves. Source families are
			classified by the host of each claim's URL.
		</p>
	</section>

	<section>
		<h2>Claims by field</h2>
		<ul class="rows fields">
			{#each stats.fields as field (field.key)}
				<li>
					<span class="name">{field.label}</span>
					<span class="numbers">
						{count(field.claims)} claims · {count(field.sites)} sites
						{#if field.multiSourceSites > 0}
							· {count(field.multiSourceSites)} sites with multiple sources
						{/if}
					</span>
					<span class="date">
						{field.topSource ?? 'Unknown source'}
						{#if field.latest}
							· latest <time datetime={field.latest}>{field.latest}</time>
						{/if}
					</span>
				</li>
			{/each}
		</ul>
	</section>

	<section>
		<h2>Most cited domains</h2>
		<ul class="rows">
			{#each domains as domain (domain.host)}
				<li>
					<External href={`https://${domain.host}`}>{domain.label}</External>
					<span class="numbers"> {count(domain.claims)} claims · {count(domain.sites)} sites </span>
					<span class="date">
						{#if domain.latest}
							Latest access <time datetime={domain.latest}>{domain.latest}</time>
						{:else}
							No access date
						{/if}
					</span>
				</li>
			{/each}
		</ul>
		{#if stats.domainCount > domains.length}
			<p class="note">
				Showing the first {domains.length} of {count(stats.domainCount)} cited domains.
			</p>
		{/if}
	</section>
</Page>

<style>
	h1 {
		overflow-wrap: anywhere;
	}

	section {
		margin-top: 2.5rem;
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	.figures {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 1px;
		max-width: 52rem;
		margin-top: 2rem;
		border: 1px solid var(--line);
		background: var(--line);
	}

	.figures > div {
		min-width: 0;
		padding: 1rem;
		background: var(--ground);
	}

	.figures dt {
		color: var(--muted);
		font-size: 0.75rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	.figures .figure {
		margin-top: 0.25rem;
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}

	.rows {
		list-style: none;
		max-width: 52rem;
	}

	.rows li {
		display: grid;
		gap: 0.25rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		overflow-wrap: anywhere;
	}

	.name {
		min-width: 0;
	}

	.numbers,
	.date,
	.note {
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.note {
		max-width: 52rem;
		margin-top: 0.75rem;
	}

	@media (min-width: 48em) {
		.figures {
			grid-template-columns: repeat(5, minmax(0, 1fr));
		}

		.rows li {
			grid-template-columns: minmax(0, 1fr) auto minmax(10rem, 13rem);
			align-items: baseline;
			column-gap: 1rem;
		}

		.date {
			text-align: right;
		}
	}
</style>
