<script lang="ts">
	import { PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Site, siteTitle } from '#lib/data/sites.ts';
	import { formatMeters, nearbySitesFrom } from '#lib/facility/nearby.ts';
	import Sheet from './Sheet.svelte';

	interface Props {
		/** `[lon, lat]` of the visitor's position. */
		origin: [number, number];
		sites: Site[];
		heading?: string;
		onpick(site: Site): void;
		onclose(): void;
	}
	let { origin, sites, heading = 'Sites near you', onpick, onclose }: Props = $props();

	const rows = $derived(nearbySitesFrom(sites, origin));
</script>

<Sheet {heading} closeLabel="Close nearby sites" {onclose}>
	<p class="note">
		Straight-line distance to published points. City and country markers are approximate.
	</p>
	{#if rows.length > 0}
		<ul>
			{#each rows as { site, meters } (site.id)}
				<li>
					<button type="button" onclick={() => onpick(site)}>
						<span class="title">{siteTitle(site)}</span>
						<span class="meta">
							{formatMeters(meters)} · {PRECISION_LABEL[site.precision]}
							{#if site.status !== 'operating'}
								· {STATUS_LABEL[site.status]}
							{/if}
						</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="empty">No sites on record.</p>
	{/if}
</Sheet>

<style>
	.note,
	.empty {
		padding: 0.5rem max(1rem, env(safe-area-inset-right)) 0.5rem
			max(1rem, env(safe-area-inset-left));
		color: var(--muted);
	}

	li {
		border-top: 1px solid var(--line);
	}

	button {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0.75rem max(1rem, env(safe-area-inset-right)) 0.75rem
			max(1rem, env(safe-area-inset-left));
		text-align: start;
		cursor: pointer;
		transition: color 150ms;
	}

	button:hover {
		color: var(--signal);
	}

	button:focus-visible {
		outline-offset: -2px;
	}

	.title {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.meta {
		flex: none;
		color: var(--muted);
		font-size: 0.75rem;
		font-variant-numeric: tabular-nums;
	}
</style>
