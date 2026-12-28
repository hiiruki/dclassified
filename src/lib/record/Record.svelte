<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import OpenRecord from './OpenRecord.svelte';

	let props: ComponentProps<typeof OpenRecord> = $props();
</script>

<!-- Nothing of one record may carry over to the next: not its facts, its messages or its wipe. -->
{#key props.site.id}
	<OpenRecord {...props} />
{/key}
