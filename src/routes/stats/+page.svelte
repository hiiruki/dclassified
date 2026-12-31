<script lang="ts">
	import { STATUS_LABEL } from '#lib/data/labels.ts';
	import { count } from '#lib/hud/count.ts';
	import Glyph from '#lib/hud/Glyph.svelte';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import Bar from '#lib/stats/Bar.svelte';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const stats = $derived(data.stats);
	const decimal = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
	const pueNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
	const plainYear = new Intl.NumberFormat('en', { useGrouping: false, maximumFractionDigits: 1 });

	const megawatts = (value: number) => `${decimal.format(value)} MW`;
	const pue = (value: number | null) =>
		value === null ? 'No public record' : pueNumber.format(value);
	const year = (value: number | null) =>
		value === null ? 'No public record' : plainYear.format(value);
	const formatShare = (share: number) => {
		if (share <= 0) return '0%';
		if (share < 0.005) return '<1%';
		return `${Math.round(share * 100)}%`;
	};
	const ratio = (part: number, whole: number) => (whole === 0 ? 0 : part / whole);
	const sites = (value: number) => `${count(value)} ${value === 1 ? 'site' : 'sites'}`;

	const capacityMax = $derived(Math.max(1, ...stats.capacity.buckets.map((row) => row.value)));
	const pueMax = $derived(Math.max(1, ...stats.pue.buckets.map((row) => row.value)));
	const yearMax = $derived(Math.max(1, ...stats.years.buckets.map((row) => row.value)));
	const countryMax = $derived(Math.max(1, ...stats.topCountries.map((row) => row.sites)));
	const operatorMax = $derived(Math.max(1, ...stats.topOperators.map((row) => row.sites)));
	const capacityCountryMax = $derived(
		Math.max(1, ...stats.topCapacityCountries.map((row) => row.capacityMw))
	);

	const description = $derived(
		`Dataset statistics for ${count(stats.total)} active sites: coverage, location precision, published capacity, PUE, opening years, countries and operators.`
	);
</script>

<Head title="Dataset statistics · DCLASSIFIED" {description} path={resolve('/stats')} />

<Page stats={true}>
	<h1>Dataset statistics</h1>
	<div class="prose">
		<p>
			{count(stats.total)} active sites in {count(stats.countries)} countries, with
			{count(stats.operators)} operators on record as of
			<time datetime={stats.generated}>{stats.generated}</time>. Every count describes what public
			sources publish. Missing values are counted separately and never estimated.
		</p>
	</div>

	<dl class="figures">
		<div>
			<dt>Active sites</dt>
			<dd class="figure">{count(stats.total)}</dd>
			<dd class="note">{count(stats.buildingOutlines)} with a building outline</dd>
		</div>
		<div>
			<dt>Operators</dt>
			<dd class="figure">{count(stats.operators)}</dd>
			<dd class="note">Grouped operator names</dd>
		</div>
		<div>
			<dt>Countries</dt>
			<dd class="figure">{count(stats.countries)}</dd>
			<dd class="note">With at least one site</dd>
		</div>
		<div>
			<dt>Published capacity</dt>
			<dd class="figure">{megawatts(stats.capacity.totalMw)}</dd>
			<dd class="note">
				{count(stats.capacity.known)} sites report a value ({formatShare(
					ratio(stats.capacity.known, stats.total)
				)})
			</dd>
		</div>
	</dl>

	<section>
		<h2>What is on record</h2>
		<div class="prose">
			<p>
				Share of active sites with at least one public value for each field.
				<a href={resolve('/quality')}>All fields and sources</a>
			</p>
		</div>
		<ul class="measures">
			{#each stats.coverage as row (row.key)}
				<li>
					<div class="row-head">
						<span>{row.label}</span>
						<span class="number">
							{count(row.value)}
							<span class="muted">{formatShare(row.share)}</span>
						</span>
					</div>
					<Bar value={row.value} max={stats.total} />
				</li>
			{/each}
		</ul>
	</section>

	<div class="pair">
		<section>
			<h2>Location precision</h2>
			<ul class="measures glyphs">
				{#each stats.precision as row (row.key)}
					<li>
						<Glyph precision={row.key} status="operating" />
						<div>
							<div class="row-head">
								<span>{row.label}</span>
								<span class="number">
									{count(row.value)}
									<span class="muted">{formatShare(row.share)}</span>
								</span>
							</div>
							<Bar value={row.value} max={stats.total} />
						</div>
					</li>
				{/each}
			</ul>
		</section>

		<section>
			<h2>Status</h2>
			<ul class="measures glyphs">
				{#each stats.status as row (row.key)}
					<li>
						<Glyph precision="building" status={row.key} />
						<div>
							<div class="row-head">
								<span>{row.label}</span>
								<span class="number">
									{count(row.value)}
									<span class="muted">{formatShare(row.share)}</span>
								</span>
							</div>
							<Bar value={row.value} max={stats.total} />
						</div>
					</li>
				{/each}
			</ul>
		</section>
	</div>

	<div class="pair">
		<section>
			<h2>Countries by site count</h2>
			<ol class="ranked">
				{#each stats.topCountries as row (row.code)}
					<li>
						<div class="row-head">
							<a href={resolve('/country/[code]', { code: row.slug })}><bdi>{row.name}</bdi></a>
							<span class="number">
								{count(row.sites)}
								<span class="muted">{formatShare(row.share)}</span>
							</span>
						</div>
						<Bar value={row.sites} max={countryMax} />
					</li>
				{/each}
			</ol>
			<p class="note">
				Ten largest of {count(stats.countries)}. <a href={resolve('/countries')}>All countries</a>
			</p>
		</section>

		<section>
			<h2>Operators by site count</h2>
			<ol class="ranked">
				{#each stats.topOperators as row (row.name)}
					<li>
						<div class="row-head">
							{#if row.linkable}
								<a href={resolve('/operator/[slug]', { slug: row.slug })}><bdi>{row.name}</bdi></a>
							{:else}
								<bdi>{row.name}</bdi>
							{/if}
							<span class="number">
								{count(row.sites)}
								<span class="muted">{formatShare(row.share)}</span>
							</span>
						</div>
						<Bar value={row.sites} max={operatorMax} />
					</li>
				{/each}
			</ol>
			<p class="note">Ten largest grouped operator names.</p>
		</section>
	</div>

	<section>
		<h2>Published capacity</h2>
		<div class="prose">
			<p>
				The total is the sum of the capacity each source publishes, including sites listed as
				planned or under construction. It is not the total capacity of the world or of every site in
				this dataset. Missing values stay empty.
			</p>
		</div>

		{#if stats.capacity.known > 0}
			<dl class="summary">
				<div>
					<dt>Total on record</dt>
					<dd>{megawatts(stats.capacity.totalMw)}</dd>
				</div>
				<div>
					<dt>Median site</dt>
					<dd>
						{stats.capacity.medianMw === null
							? 'No public record'
							: megawatts(stats.capacity.medianMw)}
					</dd>
				</div>
				<div>
					<dt>Largest site</dt>
					<dd>
						{stats.capacity.maxMw === null ? 'No public record' : megawatts(stats.capacity.maxMw)}
					</dd>
				</div>
			</dl>

			<h3>By status</h3>
			<ul class="measures">
				{#each stats.capacity.byStatus as row (row.key)}
					<li>
						<div class="row-head">
							<span>{row.label}</span>
							<span class="number">
								{megawatts(row.totalMw)}
								<span class="muted">{sites(row.sites)} · {formatShare(row.share)}</span>
							</span>
						</div>
						<Bar value={row.totalMw} max={stats.capacity.totalMw} />
					</li>
				{/each}
			</ul>

			<div class="pair">
				<div class="part">
					<h3>Capacity per site</h3>
					<ul class="measures">
						{#each stats.capacity.buckets as row (row.label)}
							<li>
								<div class="row-head">
									<span>{row.label}</span>
									<span class="number">
										{count(row.value)}
										<span class="muted">{formatShare(row.share)}</span>
									</span>
								</div>
								<Bar value={row.value} max={capacityMax} />
							</li>
						{/each}
					</ul>
				</div>

				<div class="part">
					<h3>Countries by published capacity</h3>
					<ol class="ranked">
						{#each stats.topCapacityCountries as row (row.code)}
							<li>
								<div class="row-head">
									<a href={resolve('/country/[code]', { code: row.slug })}><bdi>{row.name}</bdi></a>
									<span class="number">{megawatts(row.capacityMw)}</span>
								</div>
								<Bar value={row.capacityMw} max={capacityCountryMax} />
								<span class="sub">
									{sites(row.sites)} with a value · {formatShare(row.share)} of published capacity
								</span>
							</li>
						{/each}
					</ol>
				</div>
			</div>

			<h3 class="subhead">Largest published capacities</h3>
			<ol class="ranked">
				{#each stats.topSites as site (site.id)}
					<li>
						<div class="row-head">
							{#if site.slug}
								<a href={resolve('/dc/[slug]', { slug: site.slug })} data-sveltekit-reload>
									<bdi>{site.name ?? 'Unnamed data center'}</bdi>
								</a>
							{:else}
								<bdi>{site.name ?? 'Unnamed data center'}</bdi>
							{/if}
							<span class="number">{megawatts(site.capacityMw)}</span>
						</div>
						<span class="sub">
							{STATUS_LABEL[site.status]} · {site.operator ?? 'No operator on record'} ·
							{site.countryName}
						</span>
					</li>
				{/each}
			</ol>
		{:else}
			<p class="note">No capacity is on public record yet.</p>
		{/if}
	</section>

	<div class="pair">
		<section>
			<h2>Published opening year</h2>
			<div class="prose">
				<p>
					{count(stats.years.known)} of {count(stats.total)} sites have a published opening year,
					with a median of {year(stats.years.median)}. Includes announced future openings.
					<a href={resolve('/timeline')}>Browse by year</a>
				</p>
			</div>
			{#if stats.years.known > 0}
				<ul class="measures">
					{#each stats.years.buckets as row (row.label)}
						<li>
							<div class="row-head">
								<span>{row.label}</span>
								<span class="number">
									{count(row.value)}
									<span class="muted">{formatShare(row.share)}</span>
								</span>
							</div>
							<Bar value={row.value} max={yearMax} />
						</li>
					{/each}
				</ul>
			{:else}
				<p class="note">No opening year is on public record yet.</p>
			{/if}
		</section>

		<section>
			<h2>PUE on record</h2>
			<div class="prose">
				{#if stats.pue.known > 0}
					<p>
						{count(stats.pue.known)} of {count(stats.total)} sites have a published PUE. Median
						{pue(stats.pue.median)}; 90th percentile {pue(stats.pue.p90)}.
					</p>
				{:else}
					<p>No site has a published PUE yet.</p>
				{/if}
			</div>
			{#if stats.pue.known > 0}
				<ul class="measures">
					{#each stats.pue.buckets as row (row.label)}
						<li>
							<div class="row-head">
								<span>{row.label}</span>
								<span class="number">
									{count(row.value)}
									<span class="muted">{formatShare(row.share)}</span>
								</span>
							</div>
							<Bar value={row.value} max={pueMax} />
						</li>
					{/each}
				</ul>
			{:else}
				<p class="note">No PUE is on public record yet.</p>
			{/if}
		</section>
	</div>

	<section>
		<h2>Read further</h2>
		<div class="prose">
			<p>
				Field-level coverage and the sources behind these numbers are on the
				<a href={resolve('/quality')}>data quality page</a>. The
				<a href={resolve('/changes')}>change log</a> records what each refresh updates.
			</p>
		</div>
	</section>
</Page>

<style>
	section {
		margin-top: 2.5rem;
	}

	h2 {
		margin-bottom: 0.75rem;
	}

	h3 {
		margin-bottom: 0.5rem;
		font-size: 1rem;
		font-weight: 700;
	}

	.muted,
	.note,
	.sub {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.note {
		margin-top: 0.75rem;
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

	.figures dt,
	.summary dt {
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

	.figures .note {
		margin-top: 0.25rem;
	}

	.measures,
	.ranked {
		max-width: 52rem;
		margin-top: 0.75rem;
		list-style: none;
	}

	.measures li,
	.ranked li {
		min-width: 0;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	.glyphs li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		column-gap: 0.75rem;
		align-items: start;
	}

	.row-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		margin-bottom: 0.375rem;
		min-width: 0;
	}

	.row-head > :first-child {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.number {
		font-variant-numeric: tabular-nums;
		text-align: right;
	}

	.sub {
		display: block;
		margin-top: 0.25rem;
	}

	.subhead {
		margin-top: 1.5rem;
	}

	.pair {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		row-gap: 2.5rem;
		column-gap: 2.5rem;
		margin-top: 2.5rem;
	}

	.pair > section,
	.pair > .part {
		min-width: 0;
	}

	.pair > section {
		margin-top: 0;
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 2rem;
		margin-top: 1rem;
		max-width: 52rem;
	}

	.summary > div {
		min-width: 9rem;
		padding-top: 0.5rem;
		border-top: 1px solid var(--line);
	}

	.summary dd {
		font-size: 1.125rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}

	@media (min-width: 48em) {
		.figures {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}

	@media (min-width: 56em) {
		.pair {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
</style>
