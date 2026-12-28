export type LonLat = [lon: number, lat: number];
export type Ring = LonLat[];

export interface Shape {
	outers: Ring[];
	holes: Ring[];
	/** west, south, east, north */
	bbox: [number, number, number, number];
}

const EARTH_RADIUS_M = 6_371_008.8;
const RADIANS = Math.PI / 180;
export const METERS_PER_DEGREE = EARTH_RADIUS_M * RADIANS;

export function createShape(outers: Ring[], holes: Ring[] = []): Shape {
	const bbox: Shape['bbox'] = [180, 90, -180, -90];
	for (const ring of outers) {
		for (const [lon, lat] of ring) {
			bbox[0] = Math.min(bbox[0], lon);
			bbox[1] = Math.min(bbox[1], lat);
			bbox[2] = Math.max(bbox[2], lon);
			bbox[3] = Math.max(bbox[3], lat);
		}
	}
	return { outers, holes, bbox };
}

/** Consecutive point pairs of a closed ring. */
function* edges(ring: Ring): Generator<[LonLat, LonLat]> {
	let previous = ring[0];
	for (const point of ring) {
		if (previous && previous !== point) yield [previous, point];
		previous = point;
	}
}

function crossings(ring: Ring, lat: number): number[] {
	const lons: number[] = [];
	for (const [a, b] of edges(ring)) {
		if (a[1] > lat !== b[1] > lat) {
			lons.push(a[0] + ((lat - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
		}
	}
	return lons;
}

/** An indexed loop, not `crossings`: every site is tested against whole national borders. */
function inRing(ring: Ring, [lon, lat]: LonLat): boolean {
	let inside = false;
	for (let i = 1; i < ring.length; i++) {
		const a = ring[i - 1] as LonLat;
		const b = ring[i] as LonLat;
		if (a[1] > lat === b[1] > lat) continue;
		if (a[0] + ((lat - a[1]) / (b[1] - a[1])) * (b[0] - a[0]) > lon) inside = !inside;
	}
	return inside;
}

export function nearBbox([west, south, east, north]: Shape['bbox'], point: LonLat, meters: number) {
	const lat = meters / METERS_PER_DEGREE;
	const lon = lat / Math.max(Math.cos(point[1] * RADIANS), 0.01);
	return (
		point[0] >= west - lon &&
		point[0] <= east + lon &&
		point[1] >= south - lat &&
		point[1] <= north + lat
	);
}

export function contains(shape: Shape, point: LonLat): boolean {
	return (
		nearBbox(shape.bbox, point, 0) &&
		shape.outers.some((ring) => inRing(ring, point)) &&
		!shape.holes.some((ring) => inRing(ring, point))
	);
}

/** Flat projection around `origin`, exact enough for the few kilometers it is used over. */
function toMeters(origin: LonLat, [lon, lat]: LonLat): [number, number] {
	return [
		(lon - origin[0]) * METERS_PER_DEGREE * Math.cos(origin[1] * RADIANS),
		(lat - origin[1]) * METERS_PER_DEGREE
	];
}

export function distance(a: LonLat, b: LonLat): number {
	return Math.hypot(...toMeters(a, b));
}

/** Meters from a point to the nearest edge, 0 inside. */
export function distanceToShape(shape: Shape, point: LonLat): number {
	if (contains(shape, point)) return 0;
	let nearest = Number.POSITIVE_INFINITY;
	for (const ring of shape.outers) {
		for (const [a, b] of edges(ring)) {
			const [ax, ay] = toMeters(point, a);
			const [bx, by] = toMeters(point, b);
			const [dx, dy] = [bx - ax, by - ay];
			const length = dx * dx + dy * dy;
			const t = length === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length));
			nearest = Math.min(nearest, Math.hypot(ax + t * dx, ay + t * dy));
		}
	}
	return nearest;
}

/** Signed area in square degrees and the centroid. */
function measure(ring: Ring): { area: number; centroid: LonLat } {
	const [x0, y0] = ring[0] as LonLat;
	let [area, x, y] = [0, 0, 0];
	for (const [a, b] of edges(ring)) {
		// Relative to the first point: full coordinates lose the precision a small building needs.
		const [ax, ay, bx, by] = [a[0] - x0, a[1] - y0, b[0] - x0, b[1] - y0];
		const cross = ax * by - bx * ay;
		area += cross / 2;
		x += ((ax + bx) * cross) / 6;
		y += ((ay + by) * cross) / 6;
	}
	return { area, centroid: area === 0 ? [x0, y0] : [x0 + x / area, y0 + y / area] };
}

export function areaM2(shape: Shape): number {
	const degrees = (rings: Ring[]) =>
		rings.reduce((sum, ring) => sum + Math.abs(measure(ring).area), 0);
	return (
		(degrees(shape.outers) - degrees(shape.holes)) *
		METERS_PER_DEGREE ** 2 *
		Math.cos(shape.bbox[1] * RADIANS)
	);
}

/** The centroid of the largest part, or a point next to it when that falls outside the shape. */
export function interiorPoint(shape: Shape): LonLat {
	const largest = shape.outers
		.map(measure)
		.reduce((a, b) => (Math.abs(b.area) > Math.abs(a.area) ? b : a));
	const { centroid } = largest;
	if (contains(shape, centroid)) return centroid;

	const lat = centroid[1];
	const lons = [...shape.outers, ...shape.holes]
		.flatMap((ring) => crossings(ring, lat))
		.sort((a, b) => a - b);
	let best = centroid;
	let widest = 0;
	for (const [i, lon] of lons.entries()) {
		const next = lons[i + 1];
		if (next === undefined || next - lon <= widest) continue;
		const middle: LonLat = [(lon + next) / 2, lat];
		if (!contains(shape, middle)) continue;
		best = middle;
		widest = next - lon;
	}
	return best;
}

/** Joins ways end to end into closed rings. Ways that never close are left out. */
export function assembleRings(ways: Ring[]): Ring[] {
	const same = (a?: LonLat, b?: LonLat) => a?.[0] === b?.[0] && a?.[1] === b?.[1];
	const rings: Ring[] = [];
	const open = [...ways];
	while (open.length > 0) {
		let ring = open.shift() as Ring;
		while (!same(ring[0], ring.at(-1))) {
			const end = ring.at(-1);
			const next = open.findIndex((way) => same(way[0], end) || same(way.at(-1), end));
			if (next === -1) break;
			const [way] = open.splice(next, 1) as [Ring];
			ring = ring.concat((same(way[0], end) ? way : way.toReversed()).slice(1));
		}
		if (ring.length >= 4 && same(ring[0], ring.at(-1))) rings.push(ring);
	}
	return rings;
}

export function round([lon, lat]: LonLat, decimals: number): LonLat {
	return [Number(lon.toFixed(decimals)), Number(lat.toFixed(decimals))];
}
