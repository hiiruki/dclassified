<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { createSiteSearch, type SearchResult, type SiteSearch } from '#lib/data/search.ts';
	import type { Site } from '#lib/data/sites.ts';
	import { usesSingleKeys } from '#lib/state/preferences.ts';
	import type SearchDialog from './SearchDialog.svelte';

	interface Props {
		/** Folder of the published data, ending in `/`. Only in the browser. */
		dataFolder(): URL;
		/** Null until they loaded. */
		sites: Site[] | null;
		/** Whether the map leaves out some sites. */
		filtered: boolean;
		/** The sites will not come any more. */
		failed: boolean;
		onpick(result: SearchResult): void;
	}
	let { dataFolder, sites, filtered, failed, onpick }: Props = $props();

	let button: HTMLButtonElement;
	let phase = $state<'idle' | 'loading' | 'failed'>('idle');
	let singleKeys = $state(true);
	let search = $state.raw<SiteSearch>();
	let Dialog = $state.raw<typeof SearchDialog>();
	let dialog = $state.raw<SearchDialog>();
	/** Keys pressed after `/` while the dialog still loads. */
	let typed = '';

	onMount(() => {
		singleKeys = usesSingleKeys();
		return () => search?.close();
	});

	async function load() {
		if (!search) {
			search = createSiteSearch(dataFolder().href);
			// Starts the download. The dialog asks again and says so if that fails too.
			search.find('', 1).catch(() => {});
		}
		Dialog ??= (await import('./SearchDialog.svelte')).default;
	}
	const warmUp = () => load().catch(() => {});

	export async function open() {
		if (phase === 'loading') return;
		phase = 'loading';
		typed = '';
		try {
			await load();
			await tick();
			dialog?.show(button.getBoundingClientRect(), typed);
			phase = 'idle';
		} catch (error) {
			console.error(error);
			phase = 'failed';
		}
	}

	function keep(event: KeyboardEvent) {
		if (phase !== 'loading' || event.defaultPrevented) return;
		if (event.key.length > 1 || event.ctrlKey || event.metaKey || event.altKey) return;
		typed += event.key;
		event.preventDefault();
	}

	function pick(result: SearchResult) {
		// The dialog gave the focus back. Where nothing had it, the page could not move it on.
		if (document.activeElement === document.body) button.focus({ preventScroll: true });
		onpick(result);
	}
</script>

<svelte:window onkeydown={keep} />

<button
	bind:this={button}
	type="button"
	class="search panel"
	aria-haspopup="dialog"
	aria-keyshortcuts={singleKeys ? '/ Control+K Meta+K' : 'Control+K Meta+K'}
	onclick={open}
	onpointerenter={warmUp}
	onfocus={warmUp}
>
	<svg viewBox="0 0 16 16" aria-hidden="true">
		<circle cx="6.5" cy="6.5" r="4.75" />
		<path d="m10 10 4.5 4.5" />
	</svg>
	{#if phase === 'failed'}
		<span class="fault">Search did not load. Try again.</span>
	{:else}
		<span>Search</span>
		<span class="scope"
			>{phase === 'loading' ? 'loading' : 'site, operator, place, coordinates'}</span
		>
		<kbd aria-hidden="true">{singleKeys ? '/' : 'Ctrl K'}</kbd>
	{/if}
</button>
<div class="unseen" role="status">{phase === 'failed' ? 'Search did not load.' : ''}</div>

{#if Dialog && search}
	<Dialog
		bind:this={dialog}
		bind:singleKeys
		{search}
		{sites}
		{filtered}
		pageFailed={failed}
		onpick={pick}
	/>
{/if}

<style>
	button {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding-inline: max(0.75rem, env(safe-area-inset-left)) max(0.75rem, env(safe-area-inset-right));
		text-align: start;
		cursor: text;
		transition: color 150ms;
	}

	button:hover {
		color: var(--signal);
	}

	button:focus-visible {
		outline-offset: -2px;
	}

	svg {
		flex: none;
		width: 1rem;
		height: 1rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	.scope {
		overflow: hidden;
		color: var(--muted);
		font-size: 0.75rem;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.fault {
		color: var(--fault);
	}

	kbd {
		flex: none;
		margin-left: auto;
		padding-inline: 0.375rem;
		border: 1px solid var(--line);
		color: var(--muted);
		font: inherit;
		font-size: 0.75rem;
	}

	@media (hover: none) and (pointer: coarse) {
		kbd {
			display: none;
		}
	}

	@media (scripting: none) {
		button {
			display: none;
		}
	}
</style>
