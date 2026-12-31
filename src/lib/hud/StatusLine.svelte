<script module lang="ts">
	import type { MapStatus } from '#lib/map/types.ts';

	/** `failed`: the map code itself did not load or start. */
	export type HudStatus = MapStatus | 'failed';

	/** Something the visitor should know once, whatever the map does. */
	export interface Notice {
		headline: string;
		detail: string;
	}

	interface Message {
		headline: string;
		detail?: string;
		tone?: 'notice' | 'fault';
		/** Shown in place of the map, because there is none. */
		block?: boolean;
		reload?: boolean;
		/** The list needs no map, so it still works. */
		list?: boolean;
		/** Shows the detail only after 15 seconds, without script, because script may be what is missing. */
		late?: boolean;
	}

	const MESSAGES: Record<HudStatus, Message | null> = {
		starting: {
			headline: 'Starting map.',
			detail: 'This takes longer than usual. Check the connection, then reload the page.',
			late: true
		},
		live: null,
		'no-tiles': {
			headline: 'Detailed map unavailable.',
			detail:
				'The tile server did not answer. Trying again every 15 seconds. Zoom out for coastlines and sites.',
			tone: 'notice'
		},
		'no-sites': {
			headline: 'Site list did not load.',
			detail: 'The map has no markers. Reload to try again.',
			tone: 'fault',
			reload: true
		},
		'no-webgl': {
			headline: 'No map: WebGL2 is missing.',
			detail: 'Opening the list of sites instead.',
			tone: 'fault',
			block: true,
			list: true
		},
		lost: {
			headline: 'Map interrupted.',
			detail:
				'The browser took back its graphics memory. The map returns when the browser restores it. If it does not, reload. The list of sites works without a map.',
			tone: 'fault',
			block: true,
			reload: true,
			list: true
		},
		failed: {
			headline: 'Map did not load.',
			detail:
				'The map code did not arrive or could not start. Check the connection, then reload. The list of sites works without a map.',
			tone: 'fault',
			block: true,
			reload: true,
			list: true
		}
	};

	const NO_SCRIPT: Message = {
		headline: 'No map: JavaScript is off.',
		detail: 'The map needs JavaScript. The counts on this page do not.',
		tone: 'fault',
		block: true
	};
</script>

<script lang="ts">
	import { resolve } from '$app/paths';

	interface Props {
		status: HudStatus;
		notice?: Notice | null;
		ondismiss?(): void;
	}
	let { status, notice = null, ondismiss }: Props = $props();

	const message = $derived(MESSAGES[status]);
</script>

{#snippet body({ headline, detail, tone, reload, list, late }: Message)}
	<div class="message panel">
		<p class={['label', tone]}>{headline}</p>
		{#if detail}
			<p class={{ late }}>{detail}</p>
		{/if}
		{#if reload || list}
			<div class="actions">
				{#if reload}
					<button type="button" class="label" onclick={() => location.reload()}>Reload</button>
				{/if}
				{#if list}
					<!-- Filter and selection are in the address and go along. -->
					<a
						class="label"
						href={resolve('/list')}
						onclick={({ currentTarget }) => {
							currentTarget.hash = location.hash;
						}}
					>
						Open the list
					</a>
				{/if}
			</div>
		{/if}
	</div>
{/snippet}

<!-- Always present and empty while live, so a later message is announced. -->
<div class={['status', message?.block && 'block']} role="status">
	{#if notice}
		<div class="message panel">
			<p class="label notice">{notice.headline}</p>
			<p>{notice.detail}</p>
			<div class="actions">
				<button type="button" class="label" onclick={ondismiss}>Dismiss</button>
			</div>
		</div>
	{/if}
	{#if message}
		{@render body(message)}
	{/if}
</div>
<noscript class="block">{@render body(NO_SCRIPT)}</noscript>

<style>
	.status,
	noscript {
		grid-area: status;
	}

	.message {
		padding: 0.5rem 0.75rem;
		border-width: 0 0 1px;
	}

	.label {
		font-size: inherit;
		font-weight: 700;
	}

	.late {
		visibility: hidden;
		max-height: 0;
		animation: late 1ms 15s forwards;
	}

	@keyframes late {
		to {
			visibility: visible;
			max-height: none;
		}
	}

	.notice {
		color: var(--notice);
	}

	.fault {
		color: var(--fault);
	}

	.block .message {
		display: grid;
		gap: 0.5rem;
		justify-items: start;
		max-width: 30rem;
		margin: 0.75rem;
		padding: 1rem;
		border-width: 1px;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 0.5rem;
	}

	.actions > * {
		display: flex;
		align-items: center;
		min-height: 2.75rem;
		padding-inline: 1rem;
		border: 1px solid var(--line);
		color: var(--signal);
		text-decoration: none;
		cursor: pointer;
		transition:
			background-color 150ms,
			color 150ms;
	}

	.actions > :hover {
		background: var(--signal);
		color: var(--ground);
	}

	.actions > :active {
		background: var(--text);
		color: var(--ground);
	}

	@media (scripting: none) {
		.status {
			display: none;
		}
	}

	@media (max-height: 26em) {
		.status:not(.block) {
			position: relative;
			z-index: 3;
			height: 0;
		}

		.status:not(.block) .message {
			position: absolute;
			top: 0.25rem;
			left: 0;
			width: min(100%, 30rem);
			margin-top: 0;
			background: var(--panel);
		}
	}

	@media (min-width: 40em) {
		.message {
			margin-top: 0.5rem;
			padding-inline: 1rem;
			border-width: 1px;
		}

		.block {
			grid-area: 1 / 2 / -2 / -1;
			place-self: center;
		}
	}
</style>
