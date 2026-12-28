<script lang="ts">
	import { STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Site, siteTitle } from '#lib/data/sites.ts';
	import { sharedPoint } from './facts.ts';
	import Sheet from './Sheet.svelte';

	interface Props {
		/** All at the same point. */
		sites: Site[];
		onpick(site: Site): void;
		onclose(): void;
	}
	let { sites, onpick, onclose }: Props = $props();

	const { heading, vague } = $derived(sharedPoint(sites));
	const rows = $derived(
		sites
			.map((site) => ({ site, title: siteTitle(site) }))
			.sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true }))
	);
</script>

<Sheet {heading} closeLabel="Close list" {onclose}>
	{#if vague}
		<p>Their exact places are not published.</p>
	{/if}
	<ul>
		{#each rows as { site, title } (site.id)}
			<li>
				<button type="button" onclick={() => onpick(site)}>
					<span class="title">{title}</span>
					<span class="status">{STATUS_LABEL[site.status]}</span>
				</button>
			</li>
		{/each}
	</ul>
</Sheet>

<style>
	p {
		padding: 0.5rem max(1rem, env(safe-area-inset-right)) 0.5rem
			max(1rem, env(safe-area-inset-left));
		color: var(--muted);
	}

	li {
		border-top: 1px solid var(--line);
	}

	button {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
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

	.status {
		flex: none;
		color: var(--muted);
		font-size: 0.75rem;
	}
</style>
