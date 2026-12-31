<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { resolve } from '$app/paths';

	let { data } = $props();
	const KIND: Record<string, string> = {
		baseline: 'Initial dataset',
		added: 'Added',
		removed: 'Removed',
		changed: 'Changed'
	};
</script>

<Head
	title="Dataset changes · DCLASSIFIED"
	description="Sites added, removed and changed between dataset refreshes."
	path={resolve('/changes')}
/>

<Page>
	<h1>Dataset changes</h1>
	<div class="prose">
		<p>
			Every run compares its result with the previous published dataset and records what changed.
			See <a href={resolve('/new')}>New in the dataset</a> for additions only, or subscribe to the
			<a href={resolve('/changes.xml')}>Atom feed</a>.
		</p>
	</div>
	{#if data.changes.length === 0}
		<p class="note">No changes recorded yet.</p>
	{:else}
		<ol class="changes">
			{#each data.changes as change (change)}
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

	@media (pointer: coarse) {
		.changes li {
			min-height: 2.75rem;
			align-items: center;
		}

		.changes a {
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
