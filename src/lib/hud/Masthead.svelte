<script lang="ts">
	import type { Meta } from '#lib/data/schema.ts';
	import { count } from './count.ts';

	let { meta }: { meta: Meta } = $props();
</script>

<header class="panel">
	<div class="title">
		<h1>DCLASSIFIED</h1>
		<p>The cloud has an address.</p>
	</div>
	<dl>
		<div>
			<dt class="label">Sites</dt>
			<dd>{count(meta.total)}</dd>
		</div>
		<div>
			<dt class="label">Operators</dt>
			<dd>{count(meta.operators)}</dd>
		</div>
		<div>
			<dt class="label">Countries</dt>
			<dd>{count(meta.countries)}</dd>
		</div>
		<div>
			<dt class="label">Updated</dt>
			<dd><time datetime={meta.generated}>{meta.generated}</time></dd>
		</div>
	</dl>
</header>

<style>
	/* Phone: a bar flush with the top edge. */
	header {
		grid-area: masthead;
		padding: max(0.625rem, env(safe-area-inset-top)) max(0.75rem, env(safe-area-inset-right))
			0.625rem max(0.75rem, env(safe-area-inset-left));
		border-width: 0 0 1px;
	}

	.title {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		column-gap: 1rem;
	}

	h1 {
		font-size: 1.125rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		line-height: 1.4;
	}

	dl {
		display: grid;
		grid-template-columns: 1fr auto;
		column-gap: 1.5rem;
		margin-top: 0.375rem;
		font-size: 0.75rem;
	}

	dl div {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		column-gap: 0.5rem;
	}

	dt {
		color: var(--muted);
	}

	dd {
		font-variant-numeric: tabular-nums;
	}

	@media (max-width: 39.99em) {
		header {
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 1rem;
			padding-block: max(0.5rem, env(safe-area-inset-top)) 0.5rem;
		}

		.title {
			display: block;
			min-width: 0;
		}

		.title p {
			font-size: 0.75rem;
		}

		dl {
			display: flex;
			flex: none;
			margin-top: 0;
			font-size: 0.75rem;
		}

		dl div {
			display: none;
		}

		dl div:first-child {
			display: flex;
			flex-direction: column;
			align-items: flex-end;
			gap: 0;
			line-height: 1.25;
		}
	}

	@media (min-width: 40em) {
		header {
			padding: 0.75rem 1rem;
			border-width: 1px;
		}

		.title {
			display: block;
		}

		h1 {
			font-size: 1.375rem;
			line-height: 1.3;
		}
	}

	@media (min-width: 40em) and (min-height: 40em) {
		dl {
			grid-template-columns: 1fr;
			margin-top: 0.75rem;
			font-size: inherit;
		}
	}
</style>
