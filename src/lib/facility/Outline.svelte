<script lang="ts">
	import type { Facility, Status } from '#lib/data/schema.ts';
	import { count } from '#lib/hud/count.ts';
	import { BAR, drawOutline, SIZE } from './outline.ts';

	interface Props {
		footprint: NonNullable<Facility['footprint']>;
		status: Status;
	}
	let { footprint, status }: Props = $props();

	const { path, grid, bar, width, height } = $derived(drawOutline(footprint));
	const meters = (value: number) => `${count(Number(value.toFixed(value < 10 ? 1 : 0)))} m`;
</script>

<figure>
	<svg viewBox="0 0 {SIZE} {SIZE}" class={status} role="img" aria-label="Outline of the building">
		<path class="grid" d={grid} />
		<path class="building" d={path} />
		<path class="mark" d="M{BAR.x} {BAR.y - 5}v10m0-5h{bar.length.toFixed(1)}m0-5v10" />
		<text x={(BAR.x + bar.length + 8).toFixed(1)} y={BAR.y + 4.5}>{count(bar.meters)} m</text>
		<path class="arrow" d="m272 8 4.5 12h-9z" />
		<text x="272" y="33" text-anchor="middle">N</text>
	</svg>
	<figcaption>
		North is up. As mapped, it spans {meters(width)} from west to east and {meters(height)} from
		north to south.
	</figcaption>
</figure>

<style>
	figure {
		max-width: 22rem;
	}

	svg {
		width: 100%;
		border: 1px solid var(--line);
		fill: none;
		color: var(--notice);
	}

	/* As the markers have it: orange operates, yellow does not yet, and a plan has no filling. */
	.operating {
		color: var(--site);
	}

	.grid {
		stroke: var(--line);
		stroke-opacity: 0.35;
		stroke-width: 0.5;
	}

	.building {
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linejoin: round;
	}

	.building:not(.planned *) {
		fill: currentColor;
		fill-opacity: 0.25;
	}

	.mark {
		stroke: var(--text);
		stroke-width: 1.5;
	}

	text,
	.arrow {
		fill: var(--text);
	}

	text {
		font-size: 13px;
		/* Cuts the grid behind the letters. */
		paint-order: stroke;
		stroke: var(--ground);
		stroke-width: 5;
	}

	figcaption {
		margin-top: 0.75rem;
	}

	@media (forced-colors: active) {
		.mark {
			stroke: CanvasText;
		}

		text,
		.arrow {
			fill: CanvasText;
		}

		text {
			stroke: Canvas;
		}
	}
</style>
