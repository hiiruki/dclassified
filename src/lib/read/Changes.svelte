<script lang="ts">
	import type { ChangeEntry } from '#lib/data/schema.ts';
	import { count } from '#lib/hud/count.ts';
	import Head from '#lib/seo/Head.svelte';
	import { resolve } from '$app/paths';
	import Page from './Page.svelte';

	let {
		changes,
		page,
		pages,
		total,
		baseline
	}: {
		changes: ChangeEntry[];
		page: number;
		pages: number;
		total: number;
		baseline: ChangeEntry | null;
	} = $props();

	const KIND: Record<string, string> = {
		baseline: 'Initial dataset',
		added: 'Added',
		removed: 'Removed',
		changed: 'Changed'
	};
	const pagePath = (n: number) =>
		n === 1 ? resolve('/changes') : resolve('/changes/[page]', { page: String(n) });
</script>

<Head
	title={
		page === 1 ? 'Dataset changes · DCLASSIFIED' : `Dataset changes, page ${page} · DCLASSIFIED`
	}
	description="Sites added, removed and changed between dataset refreshes."
	path={pagePath(page)}
/>

<Page>
	<h1>Dataset changes</h1>
	<div class="prose">
		<p>
			Every run compares its result with the previous published dataset and records what changed.
			{count(total)} recorded changes, page {page} of {pages}. See
			<a href={resolve('/new')}>New in the dataset</a> for additions only, or subscribe to the
			<a href={resolve('/changes.xml')}>Atom feed</a>.
		</p>
	</div>
	{#if page === 1 && baseline && pages > 1}
		<p class="note">
			<strong>Initial dataset</strong> imported {count(baseline.count ?? 0)} active sites on
			<time datetime={baseline.date}>{baseline.date}</time>. Earlier changes are on
			<a href={pagePath(pages)}>page {pages}</a>.
		</p>
	{/if}
	{#if pages > 1}
		<nav class="pager" aria-label="Change pages">
			{#if page > 1}
				<a href={pagePath(1)}>Newest</a>
				<a href={pagePath(page - 1)}>Newer</a>
			{/if}
			<span>Page {page} of {pages}</span>
			{#if page < pages}
				<a href={pagePath(page + 1)}>Older</a>
				<a href={pagePath(pages)}>Oldest</a>
			{/if}
		</nav>
	{/if}
	{#if changes.length === 0}
		<p class="note">No changes recorded yet.</p>
	{:else}
		<ol class="changes">
			{#each changes as change (change)}
				<li>
					<time datetime={change.date}>{change.date}</time>
					<span class="kind">{KIND[change.kind] ?? change.kind}</span>
					{#if change.kind === 'baseline'}
						<span>{count(change.count ?? 0)} active sites imported.</span>
					{:else if change.slug}
						<a href={resolve('/dc/[slug]', { slug: change.slug })} data-sveltekit-reload>
							{change.name ?? `Site ${change.id}`}
						</a>
						{#if change.fields?.length}
							<span class="fields">{change.fields.join(', ')}</span>
						{/if}
					{:else}
						<span>Site {change.id}</span>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
	{#if pages > 1}
		<nav class="pager" aria-label="Change pages">
			{#if page > 1}
				<a href={pagePath(1)}>Newest</a>
				<a href={pagePath(page - 1)}>Newer</a>
			{/if}
			<span>Page {page} of {pages}</span>
			{#if page < pages}
				<a href={pagePath(page + 1)}>Older</a>
				<a href={pagePath(pages)}>Oldest</a>
			{/if}
		</nav>
	{/if}
</Page>

<style>
	.changes {
		list-style: none;
		margin-top: 2rem;
		max-width: 48rem;
	}

	.changes li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 0.75rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		content-visibility: auto;
		contain-intrinsic-size: auto 48px;
	}

	.pager {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 0.75rem;
		max-width: 48rem;
		margin-top: 1rem;
		font-size: 0.875rem;
	}

	.pager span {
		color: var(--muted);
	}

	@media (pointer: coarse) {
		.changes li {
			min-height: 2.75rem;
			align-items: center;
		}

		.changes a,
		.pager a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}

	time,
	.kind,
	.fields,
	.note {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.fields {
		flex-basis: 100%;
	}
</style>
