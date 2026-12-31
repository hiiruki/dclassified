<script lang="ts">
	import { count } from '#lib/hud/count.ts';
	import Page from '#lib/read/Page.svelte';
	import Head from '#lib/seo/Head.svelte';
	import { resolve } from '$app/paths';

	let { data } = $props();
</script>

<Head
	title="New in the dataset · DCLASSIFIED"
	description="Sites recently added to the public dataset, with an Atom feed of every change."
	path={resolve('/new')}
/>

<Page>
	<h1>New in the dataset</h1>
	<div class="prose">
		<p>
			Sites that a dataset refresh added to the map and the list. Changes that no public source
			confirms stay out. Subscribe with the <a href={resolve('/changes.xml')}>Atom feed</a>.
		</p>
	</div>

	{#if data.added.length === 0}
		<div class="note prose">
			<p><strong>No additions recorded yet.</strong></p>
			<p>
				{#if data.baseline}
					The dataset was first imported on
					<time datetime={data.baseline.date}>
						{data.baseline.date}
					</time>
					with {count(data.baseline.count ?? 0)} active sites. Every later refresh compares itself
					with the previous one and lists new sites here.
				{:else}
					Every refresh compares itself with the previous one and lists new sites here.
				{/if}
			</p>
			<p>
				The full history is on <a href={resolve('/changes')}>Dataset changes</a>; the feed carries
				both additions and other changes.
			</p>
		</div>
	{:else}
		<ol class="added">
			{#each data.added as change (change)}
				<li>
					<time datetime={change.date}>{change.date}</time>
					{#if change.slug}
						<a href={resolve('/dc/[slug]', { slug: change.slug })} data-sveltekit-reload>
							{change.name ?? `Site ${change.id}`}
						</a>
					{:else}
						<span>Site {change.id}</span>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}

	<p class="actions">
		<a href={resolve('/changes')}>All dataset changes</a>
		<a href={resolve('/changes.xml')}>Atom feed</a>
	</p>
</Page>

<style>
	.note {
		margin-top: 1.5rem;
	}

	.note p + p {
		margin-top: 0.75rem;
	}

	.added {
		list-style: none;
		margin-top: 2rem;
		max-width: 48rem;
	}

	.added li {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 0.75rem;
		padding-block: 0.5rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	time {
		color: var(--muted);
		font-size: 0.75rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 2rem;
	}

	.actions a {
		display: grid;
		place-items: center;
		min-height: 2.75rem;
		padding: 0.25rem 1rem;
		border: 1px solid var(--line);
		text-decoration: none;
	}

	@media (hover: hover) {
		.actions a:hover {
			background: var(--signal);
			color: var(--ground);
		}
	}

	@media (pointer: coarse) {
		.added a {
			display: inline-flex;
			align-items: center;
			min-height: 2.75rem;
		}
	}
</style>
