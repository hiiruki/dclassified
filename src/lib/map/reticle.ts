import type { Map as MapLibreMap } from 'maplibre-gl';
import { isInView, nearestLng, type View } from './camera.ts';
import { away, type Ring } from './footprint.ts';

export interface Target {
	position: [number, number];
	/**
	 * For a city or a country: a dashed ring, and nothing that looks like a hit on a building. It is
	 * gone closer than this zoom. Null for a known place.
	 */
	areaUntil: number | null;
	/** The building, null when it is not known */
	footprint: Ring[] | null;
	/** Meters from the site to its farthest corner */
	reach: number;
	/** Meters */
	height: number;
	/** Radius of the orbit circle in meters */
	orbit: number;
}

const SVG = 'http://www.w3.org/2000/svg';
/** The brackets never close in on the marker itself, which has its ring. */
const LEAST = 30;
/** Pixels between a building and the brackets beside it */
const GAP = 8;

/**
 * Pixels from the site down to its lower brackets.
 *
 * @param reach pixels on the ground from the site to its farthest corner, seen from above
 * @param distance pixels from the camera to the site
 */
export function bracketDepth(reach: number, pitch: number, distance: number): number {
	const angle = (pitch * Math.PI) / 180;
	// What is nearer to the camera is larger.
	return Math.max(LEAST, (reach * Math.cos(angle)) / (1 - (reach * Math.sin(angle)) / distance));
}

const CORNERS = [
	[-1, -1],
	[1, -1],
	[1, 1],
	[-1, 1]
] as const;

/** Where a place is on the screen, or null when it is behind the camera or the globe. */
export function onScreen(map: MapLibreMap, container: HTMLElement, position: [number, number]) {
	const view: Omit<View, 'pitch'> = {
		center: map.getCenter(),
		zoom: map.getZoom(),
		bearing: map.getBearing()
	};
	const place = { lng: nearestLng(position[0], view.center.lng), lat: position[1] };
	const visible =
		// Only the flat map repeats the world, and it hides nothing.
		map.getRenderWorldCopies() ||
		isInView(place, { ...view, height: container.clientHeight }, map.getPitch());
	return visible ? map.project(place) : null;
}

function shape(name: string, attributes: Record<string, string | number>) {
	const element = document.createElementNS(SVG, name);
	for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
	return element;
}

/**
 * The mark on the selected site. Drawn over the canvas and placed right after each frame of it, so
 * both reach the screen together. CSS plays the one contraction, nothing else runs on its own.
 */
export function createReticle(map: MapLibreMap, container: HTMLElement, still: boolean) {
	const root = shape('svg', { class: 'map-reticle', 'aria-hidden': 'true' });
	root.classList.toggle('still', still);
	const mark = shape('g', {});
	const ring = shape('circle', { r: 19 });
	const frame = shape('g', { class: 'brackets' });
	const brackets = CORNERS.map(([x, y]) => shape('path', { d: `M${-14 * x} 0H0V${-14 * y}` }));
	const dot = shape('circle', { class: 'heading', r: 4 });
	frame.append(...brackets);
	mark.append(ring, frame);
	root.append(mark, dot);
	container.append(root);

	let target: Target | null = null;
	const hide = (element: Element, hidden: boolean) => element.classList.toggle('hidden', hidden);
	const place = (element: Element, x: number, y: number) =>
		element.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);

	function update() {
		if (!target) return;
		const { areaUntil, footprint, reach, height, orbit } = target;
		const [lng, lat] = target.position;
		const position: [number, number] = [nearestLng(lng, map.getCenter().lng), lat];
		const turned = position[0] - lng;
		const zoom = map.getZoom();
		const bearing = map.getBearing();
		const at = areaUntil !== null && zoom > areaUntil ? null : onScreen(map, container, position);
		hide(root, !at);
		if (!at) return;

		place(mark, at.x, at.y);
		if (areaUntil !== null) return;

		// Above and below, the ground around the site: with the outline they would pump as it turns.
		const edge = [0, 90, 180, 270].map((side) =>
			map.project(away(position, reach, bearing + side))
		) as [typeof at, typeof at, typeof at, typeof at];
		const [ahead, right, behind, left] = edge;
		const lift =
			((height * (right.x - left.x)) / (2 * reach)) * Math.sin((map.getPitch() * Math.PI) / 180);
		const top = Math.max(LEAST, at.y - ahead.y + lift);
		const bottom = Math.max(LEAST, behind.y - at.y);
		// At the sides the outline, or a long building seen from its end would be lost between them.
		const sides = footprint?.flat().map(([x = 0, y = 0]) => map.project([x + turned, y]).x) ?? [
			left.x,
			right.x
		];
		const west = Math.min(-LEAST, Math.min(...sides) - GAP - at.x);
		const east = Math.max(LEAST, Math.max(...sides) + GAP - at.x);
		CORNERS.forEach(([x, y], i) => {
			place(brackets[i] as Element, x < 0 ? west : east, y < 0 ? -top : bottom);
		});

		const heading = map.project(away(position, orbit, bearing));
		place(dot, heading.x, heading.y);
		// With its circle, see `lock.ts`.
		hide(dot, zoom < 14);
	}
	map.on('render', update);

	return {
		aim(next: Target | null) {
			target = next;
			if (!next) hide(root, true);
			root.classList.toggle('area', next !== null && next.areaUntil !== null);
			update();
		},
		/** Open while the camera is on its way. Closing contracts the brackets onto the target. */
		close(closed: boolean) {
			root.classList.toggle('closed', closed);
		},
		remove() {
			map.off('render', update);
			root.remove();
		}
	};
}
