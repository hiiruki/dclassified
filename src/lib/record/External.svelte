<script lang="ts">
	import type { Snippet } from 'svelte';

	/** `about`: what the link supports, for screen readers. */
	let { href, about, children }: { href: string; about?: string; children: Snippet } = $props();
</script>

<!-- Source text is untrusted: anything but a web address stays plain text. -->
{#if /^https?:\/\//i.test(href)}
	<a {href} rel="noreferrer">
		{#if about}
			<span class="unseen">{about}:{' '}</span>
		{/if}{@render children()}<span class="unseen">, external site</span>
	</a>
{:else}
	{@render children()}
{/if}
