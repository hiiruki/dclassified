<script lang="ts">
	interface Props {
		headline: string;
		detail?: string;
		tone?: 'notice' | 'fault';
		actions?: { label: string; run(): void }[];
	}
	let { headline, detail, tone, actions = [] }: Props = $props();
</script>

<div class="message panel">
	<p class={['headline', tone]}>{headline}</p>
	{#if detail}
		<p>{detail}</p>
	{/if}
	{#if actions.length}
		<div>
			{#each actions as { label, run } (label)}
				<button type="button" onclick={run}>{label}</button>
			{/each}
		</div>
	{/if}
</div>

<style>
	.message {
		display: grid;
		gap: 0.5rem;
		max-width: 38rem;
		padding: 0.75rem 1rem;
		overflow-wrap: anywhere;
	}

	.headline {
		font-weight: 700;
	}

	.notice {
		color: var(--notice);
	}

	.fault {
		color: var(--fault);
	}

	div > div {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	button {
		min-height: 2.75rem;
		padding-inline: 1rem;
		border: 1px solid var(--line);
		color: var(--signal);
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	/* A tapped button would stay lit. */
	@media (hover: hover) {
		button:hover {
			background: var(--signal);
			color: var(--ground);
		}
	}

	button:active {
		background: var(--text);
		color: var(--ground);
	}
</style>
