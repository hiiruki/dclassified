<script lang="ts">
	import Changes from '#lib/read/Changes.svelte';

	let { data } = $props();
</script>

<Changes {...data} />
