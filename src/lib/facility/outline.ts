import { METERS_PER_DEGREE, type Ring, scaleAt } from '#lib/map/footprint.ts';

/** Side of the square drawing. Its units are pixels on the narrowest screen. */
export const SIZE = 288;
/** Left end of the scale bar and its height in the drawing. */
export const BAR = { x: 28, y: 264 };

/** What the building may fill: clear of the north arrow above and the scale bar below. */
const ROOM = { width: 232, height: 200, centerX: SIZE / 2, centerY: 132 };
const LONGEST_BAR = 90;

/** The largest of 1, 2, 5, 10, 20, … that is not above the limit. */
function roundBelow(limit: number): number {
	const power = 10 ** Math.floor(Math.log10(limit));
	return ([5, 2].find((step) => step * power <= limit) ?? 1) * power;
}

/** A building seen from above, north up, to scale and as large as the drawing allows. */
export function drawOutline(rings: Ring[]) {
	const points = rings.flat();
	const range = (axis: 0 | 1) => {
		const values = points.map((point) => point[axis] as number);
		return [Math.min(...values), Math.max(...values)] as const;
	};
	const [west, east] = range(0);
	const [south, north] = range(1);
	const [centerLng, centerLat] = [(west + east) / 2, (south + north) / 2];
	// A degree of longitude gets shorter toward the poles.
	const metersPerLng = scaleAt(centerLat);
	const width = (east - west) * metersPerLng;
	const height = (north - south) * METERS_PER_DEGREE;
	const scale = Math.min(ROOM.width / width, ROOM.height / height);

	const at = ([lng = 0, lat = 0]: Ring[number]) => {
		const x = ROOM.centerX + (lng - centerLng) * metersPerLng * scale;
		const y = ROOM.centerY - (lat - centerLat) * METERS_PER_DEGREE * scale;
		return `${x.toFixed(1)} ${y.toFixed(1)}`;
	};
	const meters = roundBelow(LONGEST_BAR / scale);
	const length = meters * scale;

	let grid = '';
	for (let x = BAR.x % length; x < SIZE; x += length) grid += `M${x.toFixed(1)} 0V${SIZE}`;
	for (let y = BAR.y % length; y < SIZE; y += length) grid += `M0 ${y.toFixed(1)}H${SIZE}`;

	return {
		path: rings.map((ring) => `M${ring.map(at).join('L')}Z`).join(''),
		/** Squares as wide as the scale bar is long, which starts on one of their corners. */
		grid,
		bar: { meters, length },
		/** In meters, from west to east and from north to south. */
		width,
		height
	};
}
