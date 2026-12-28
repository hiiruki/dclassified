<script lang="ts">
	import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
	import { type Site, siteTitle } from '#lib/data/sites.ts';
	import Glyph from '#lib/hud/Glyph.svelte';
	import { COLUMNS, type Column, type Sort } from './sort.ts';

	interface Props {
		/** The rows on the page. */
		sites: Site[];
		/** How many there are with those not on the page. */
		total: number;
		/** Null: by relevance. */
		sort: Sort | null;
		selected: Site | null;
		onsort(column: Column): void;
		onopen(site: Site): void;
	}
	let { sites, total, sort, selected, onsort, onopen }: Props = $props();

	let table: HTMLTableElement;

	export const focus = () => table.focus({ preventScroll: true });
	/** The button of a site, if it is on the page. */
	export const rowOf = ({ id }: Site) =>
		table.querySelector<HTMLElement>(`tr[data-site="${id}"] button`);

	const direction = (column: Column) => {
		if (sort?.column !== column) return undefined;
		return sort.descending ? 'descending' : 'ascending';
	};
</script>

<!-- The roles last where the styles below take the table apart. -->
<!-- biome-ignore-start lint/a11y/noRedundantRoles: see above -->
{#snippet fact(label: string, value: string | null)}
	<td role="cell" class={{ missing: value === null }} data-label={label}>
		{value ?? 'No public record'}
	</td>
{/snippet}

<!-- svelte-ignore a11y_no_redundant_roles -->
<table bind:this={table} role="table" aria-label="Sites" aria-rowcount={total + 1} tabindex="-1">
	<thead role="rowgroup">
		<tr role="row">
			{#each COLUMNS as [column, label] (column)}
				<th role="columnheader" scope="col" aria-sort={direction(column)} class={column}>
					<button type="button" class="label" onclick={() => onsort(column)}>
						{label}
						<svg viewBox="0 0 12 12" aria-hidden="true">
							{#if sort?.column !== column}
								<path d="m3 4.5 3-3 3 3m-6 3 3 3 3-3" />
							{:else if sort.descending}
								<path d="m2 4 4 4 4-4" />
							{:else}
								<path d="m2 8 4-4 4 4" />
							{/if}
						</svg>
					</button>
				</th>
			{/each}
		</tr>
	</thead>
	<tbody role="rowgroup">
		{#each sites as site (site.id)}
			<tr role="row" data-site={site.id} class={[site === selected && 'current', site.precision]}>
				<th role="rowheader" scope="row">
					<button
						type="button"
						aria-current={site === selected || undefined}
						onclick={() => onopen(site)}
					>
						{siteTitle(site)}
					</button>
				</th>
				{@render fact('Operator', site.operator)}
				{@render fact('City', site.city)}
				{@render fact('Country', countryName(site.country))}
				{@render fact('Status', STATUS_LABEL[site.status])}
				<td role="cell" data-label="Precision">
					<span class="marker">
						<Glyph precision={site.precision} status={site.status} />
						{PRECISION_LABEL[site.precision]}
					</span>
				</td>
			</tr>
		{/each}
	</tbody>
</table>
<!-- biome-ignore-end lint/a11y/noRedundantRoles: end -->

<style>
	/* Narrow: every row is a block of its own, and the header is where the order is set. */
	table,
	thead,
	tbody {
		display: block;
	}

	table:focus-visible {
		outline-offset: -2px;
	}

	thead tr {
		display: grid;
		grid-template-columns: repeat(3, auto);
	}

	th,
	td {
		min-width: 0;
		font-weight: inherit;
		text-align: left;
		/* Names in any script start at the same edge. */
		unicode-bidi: plaintext;
		overflow-wrap: anywhere;
	}

	thead button {
		display: flex;
		align-items: center;
		gap: 0.375rem;
		width: 100%;
		min-height: 2.75rem;
		color: var(--muted);
		text-align: left;
		cursor: pointer;
	}

	tbody button {
		color: var(--signal);
		text-align: left;
		overflow-wrap: anywhere;
		cursor: pointer;
	}

	.current button {
		color: var(--lock);
	}

	[aria-sort] button {
		color: var(--text);
		font-weight: 700;
	}

	thead button:focus-visible {
		outline-offset: -2px;
	}

	thead button:hover {
		color: var(--signal);
	}

	svg {
		flex: none;
		width: 0.75rem;
		height: 0.75rem;
		fill: none;
		stroke: var(--line);
		stroke-width: 1.5;
	}

	[aria-sort] svg,
	button:hover svg {
		stroke: currentColor;
	}

	tbody tr {
		position: relative;
		display: grid;
		grid-template-columns: 11fr 9fr;
		column-gap: 1rem;
		padding-block: 0.625rem;
		border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
	}

	tbody th,
	tbody th + td {
		grid-column: 1 / -1;
	}

	/* The whole row opens the record. */
	tbody button::after {
		position: absolute;
		inset: 0;
		content: '';
	}

	tbody button:focus-visible {
		outline: 0;
	}

	tbody button:focus-visible::after {
		outline: 2px solid var(--signal);
		outline-offset: -2px;
	}

	@media (hover: hover) {
		tbody tr:hover {
			background: var(--panel);
		}

		tbody tr:hover button {
			text-decoration: underline;
			text-underline-offset: 0.2em;
		}
	}

	/* Solid for a known place, dashed for an area, like the banner of its record. */
	.current {
		outline: 1px solid var(--lock);
		outline-offset: -1px;
	}

	.current:is(.city, .country) {
		outline-style: dashed;
	}

	.missing {
		color: var(--muted);
	}

	.marker {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	@container (max-width: 40.99rem) {
		tbody tr {
			padding-inline: 0.5rem;
		}

		thead th {
			padding-inline: 0.5rem;
		}

		/* No column says what is missing here. */
		.missing::before {
			content: attr(data-label) ': ';
		}
	}

	@container (min-width: 41rem) {
		table {
			display: table;
			width: 100%;
			/* Sticky cells lose collapsed borders. */
			border-spacing: 0;
			table-layout: fixed;
		}

		thead {
			display: table-header-group;
		}

		tbody {
			display: table-row-group;
		}

		thead tr,
		tbody tr {
			display: table-row;
		}

		th,
		td {
			padding: 0.5rem 0.625rem 0.5rem 0;
			vertical-align: top;
		}

		thead th {
			position: sticky;
			top: var(--bar, 0);
			z-index: 1;
			padding-block: 0;
			background: var(--ground);
			border-bottom: 1px solid var(--line);
		}

		tbody tr:not(:first-child) > * {
			border-top: 1px solid color-mix(in srgb, var(--line) 50%, transparent);
		}

		/* Room for their longest word. The names share the rest. */
		thead .country {
			width: 6.25rem;
		}

		thead .status {
			width: 6.75rem;
		}

		thead .precision {
			width: 7rem;
		}

		thead .name {
			width: 23%;
		}

		:is(thead, tbody) :first-child:is(th) {
			padding-left: 0.75rem;
		}
	}

	@container (min-width: 60rem) {
		thead .country {
			width: 9rem;
		}

		thead .status {
			width: 9.5rem;
		}
	}
</style>
