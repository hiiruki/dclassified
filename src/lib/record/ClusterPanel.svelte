<script lang="ts">
	import { STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Site, siteTitle } from '#lib/data/sites.ts';
	import { count } from '#lib/hud/count.ts';
	import type { MapCluster } from '#lib/map/types.ts';
	import Sheet from './Sheet.svelte';

	interface Props {
		cluster: MapCluster;
		onpick(site: Site): void;
		onzoom(): void;
		onlist?: () => void;
		onclose(): void;
	}
	let { cluster, onpick, onzoom, onlist, onclose }: Props = $props();

	const mw = (value: number) =>
		new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(value);
	const capacity = $derived(
		cluster.knownCapacity === 0
			? 'No capacity published in this cluster.'
			: `${mw(cluster.capacityMw)} MW known across ${count(cluster.knownCapacity)} of ${count(cluster.count)} sites.`
	);
</script>

<Sheet heading="{count(cluster.count)} sites in this cluster" closeLabel="Close cluster" {onclose}>
	<div class="summary">
		<p>{capacity}</p>
		<div class="cluster-actions">
			<button type="button" class="action" onclick={onzoom}>Zoom into cluster</button>
			{#if onlist && cluster.siteIds.length > 0}
				<button type="button" class="action" onclick={onlist}>Show in list</button>
			{/if}
		</div>
	</div>
	{#if cluster.operators.length}
		<section aria-label="Operators in this cluster">
			<h3>Operators</h3>
			<ul>
				{#each cluster.operators as { name, count: amount } (name)}
					<li><span class="name">{name}</span><span class="amount">{count(amount)}</span></li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if cluster.countries.length}
		<section aria-label="Countries in this cluster">
			<h3>Countries</h3>
			<ul>
				{#each cluster.countries as { name, count: amount } (name)}
					<li><span class="name">{name}</span><span class="amount">{count(amount)}</span></li>
				{/each}
			</ul>
		</section>
	{/if}
	{#if cluster.topSites.length}
		<section aria-label="Largest known sites in this cluster">
			<h3>Largest sites</h3>
			<ul class="sites">
				{#each cluster.topSites as site (site.id)}
					<li>
						<button type="button" onclick={() => onpick(site)}>
							<span class="name">{siteTitle(site)}</span>
							<span class="meta">
								{STATUS_LABEL[site.status]}
								{#if site.capacityMw != null}
									· {mw(site.capacityMw)} MW
								{/if}
							</span>
						</button>
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</Sheet>

<style>
	.summary,
	section {
		padding-inline: max(1rem, env(safe-area-inset-left)) max(1rem, env(safe-area-inset-right));
	}

	.summary {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1rem;
		padding-block: 0.75rem;
	}

	.summary p {
		flex: 1;
		min-width: 12rem;
		color: var(--muted);
	}

	.cluster-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.action,
	.sites button {
		min-height: 2.75rem;
		padding-inline: 0.75rem;
		border: 1px solid var(--line);
		color: var(--signal);
		text-align: start;
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	.sites button {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		width: 100%;
		padding-block: 0.5rem;
		border: 0;
		color: inherit;
	}

	.action:hover,
	.sites button:hover {
		background: var(--signal);
		color: var(--ground);
	}

	.action:active,
	.sites button:active {
		background: var(--text);
		color: var(--ground);
	}

	.action:focus-visible,
	.sites button:focus-visible {
		outline-offset: -2px;
	}

	section {
		padding-block: 0.75rem 0;
		border-top: 1px solid var(--line);
	}

	h3 {
		margin-bottom: 0.375rem;
		color: var(--muted);
		font-size: 0.75rem;
		font-weight: 500;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	ul {
		display: grid;
		gap: 0.125rem;
	}

	li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding-block: 0.125rem;
	}

	.name {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.amount,
	.meta {
		flex: none;
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}

	.sites {
		gap: 0;
		margin-bottom: 0.5rem;
	}

	.sites li {
		display: block;
		padding: 0;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	.sites li:first-child {
		border-top: 0;
	}
</style>
