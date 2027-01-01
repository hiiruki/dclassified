<script lang="ts">
	import External from '#lib/record/External.svelte';
	import { type Row, sourceLabel } from '#lib/record/facts.ts';

	let { rows }: { rows: Row[] } = $props();
</script>

<dl>
	{#each rows as row (row.label)}
		<div>
			<dt class="label">{row.label}</dt>
			{#if 'missing' in row}
				<dd class="label">No public record</dd>
			{:else}
				{#each [row, ...row.others] as claim, position (claim)}
					<dd class="claim">
						{#if claim.items?.length}
							<ul class="value items">
								{#each claim.items as item (item)}
									<li>{item}</li>
								{/each}
							</ul>
						{:else}
							<span class="value">
								<bdi>
									{#if claim.href}
										<External href={claim.href}>{claim.text}</External>
									{:else}
										{claim.text}
									{/if}
								</bdi>
								{#if claim.mirror}
									<a class="mirror" href={claim.mirror}>Local copy (PDF)</a>
								{/if}
							</span>
						{/if}
						<span class="sources">
							{#if position}
								<span class="other">Other claim</span>
							{/if}
							{#each claim.sources as source (source.url)}
								<span class="citation">
									<External href={source.url} about="{row.label}, source">
										{sourceLabel(source.url)}
									</External>
									<time class="accessed" datetime={source.accessed}>
										accessed {source.accessed}
									</time>
								</span>
							{/each}
						</span>
					</dd>
				{/each}
			{/if}
		</div>
	{/each}
</dl>

<style>
	dl > div {
		display: grid;
		column-gap: 1rem;
		padding-block: 0.625rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	dt,
	dd.label,
	.other {
		color: var(--muted);
	}

	/* The source stands beside the value, or below it when both do not fit. */
	.claim {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 1rem;
	}

	/* Names in any script start at the same edge. */
	.value {
		min-width: 0;
		text-align: left;
	}

	.mirror {
		display: inline-block;
		margin-left: 0.75rem;
		white-space: nowrap;
	}

	.claim + .claim {
		margin-top: 0.25rem;
	}

	.items {
		margin: 0;
		padding-left: 1.25rem;
		list-style: square;
	}

	.sources {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 1rem;
		font-size: 0.75rem;
		line-height: 1.5rem;
	}

	.citation {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		column-gap: 0.375rem;
	}

	.accessed {
		color: var(--muted);
		white-space: nowrap;
	}

	@media (pointer: coarse) {
		.sources :global(a) {
			line-height: 2.75rem;
		}

		.value :global(a) {
			display: inline-block;
			padding-block: 0.75rem;
		}
	}

	@media (min-width: 40em) {
		dl > div {
			grid-template-columns: 7.5rem minmax(0, 1fr);
			align-items: baseline;
		}

		dd {
			grid-column: 2;
		}

		.claim {
			display: grid;
			grid-template-columns: minmax(0, 1fr) 15rem;
		}
	}

	/* On paper a source is its address. */
	@media print {
		dl > div {
			break-inside: avoid;
		}

		.sources :global(a::after) {
			content: ' (' attr(href) ')';
		}
	}
</style>
