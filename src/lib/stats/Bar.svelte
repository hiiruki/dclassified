<script lang="ts">
	let { value, max }: { value: number; max: number } = $props();
	const width = $derived(max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0);
</script>

<svg class="bar" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
	<rect class="track" width="100" height="8" />
	<rect class="fill" {width} height="8" />
</svg>

<style>
	.bar {
		display: block;
		width: 100%;
		height: 0.5rem;
	}

	.track {
		fill: var(--line);
		opacity: 0.35;
	}

	.fill {
		fill: var(--site);
	}
</style>
