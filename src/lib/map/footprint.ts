import type { Position } from 'geojson';

/** The outer ring of a building: closed, longitude and latitude. */
export type Ring = Position[];

export const METERS_PER_DEGREE = 111_320;

export const scaleAt = (latitude: number) =>
	METERS_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);

/** The place a number of meters away in a compass direction, good for distances within a city. */
export function away([lng, lat]: [number, number], meters: number, bearing: number) {
	const angle = (bearing * Math.PI) / 180;
	return [
		lng + (meters * Math.sin(angle)) / scaleAt(lat),
		lat + (meters * Math.cos(angle)) / METERS_PER_DEGREE
	] as [number, number];
}

/** Meters from a point to the farthest corner of a building. */
export function reach([lng, lat]: [number, number], rings: Ring[]): number {
	const scale = scaleAt(lat);
	return Math.max(
		...rings
			.flat()
			.map(([x = 0, y = 0]) => Math.hypot((x - lng) * scale, (y - lat) * METERS_PER_DEGREE))
	);
}

export function circle(center: [number, number], meters: number): Ring {
	return Array.from({ length: 73 }, (_, i) => away(center, meters, (i % 72) * 5));
}

/** Twice the signed area in square degrees, positive when counterclockwise. */
function area(ring: Ring): number {
	let sum = 0;
	for (let i = 0; i < ring.length; i++) {
		const [x1 = 0, y1 = 0] = ring[i] as Position;
		const [x2 = 0, y2 = 0] = ring[(i + 1) % ring.length] as Position;
		sum += x1 * y2 - x2 * y1;
	}
	return sum;
}

/** Moves every wall outward, or inward when negative. */
export function grow(ring: Ring, meters: number): Ring {
	const [originX = 0, originY = 0] = ring[0] as Position;
	const scale = scaleAt(originY);
	const corners = ring
		.map(([x = 0, y = 0]) => ({
			x: (x - originX) * scale,
			y: (y - originY) * METERS_PER_DEGREE
		}))
		// The closing corner and any other repeated one would make a wall without a direction.
		.filter((corner, i, all) => {
			const next = all[(i + 1) % all.length] as typeof corner;
			return Math.hypot(next.x - corner.x, next.y - corner.y) > 0.01;
		});
	const outward = Math.sign(area(corners.map(({ x, y }) => [x, y]))) * meters;
	const normals = corners.map(({ x, y }, i) => {
		const next = corners[(i + 1) % corners.length] as { x: number; y: number };
		const length = Math.hypot(next.x - x, next.y - y);
		return { x: (next.y - y) / length, y: (x - next.x) / length };
	});
	const moved = corners.map(({ x, y }, i): Position => {
		const before = normals.at(i - 1) as { x: number; y: number };
		const after = normals[i] as { x: number; y: number };
		// Along the bisector, but a sharp corner must not shoot off.
		const by = outward / Math.max(0.5, 1 + before.x * after.x + before.y * after.y);
		return [
			originX + (x + (before.x + after.x) * by) / scale,
			originY + (y + (before.y + after.y) * by) / METERS_PER_DEGREE
		];
	});
	return [...moved, moved[0] as Position];
}

function contains(ring: Ring, [x = 0, y = 0]: Position): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [x1 = 0, y1 = 0] = ring[i] as Position;
		const [x2 = 0, y2 = 0] = ring[j] as Position;
		if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
	}
	return inside;
}

/**
 * The height the tiles give a building, or null when none of theirs is clearly the same one. Tiles
 * cut buildings at their edges and split them into parts, so pieces count together.
 */
export function heightOf(
	footprint: Ring[],
	buildings: { height: number; ring: Ring }[]
): number | null {
	const size = footprint.reduce((sum, ring) => sum + Math.abs(area(ring)), 0);
	const corners = footprint.flatMap((ring) => grow(ring, -1).slice(1));
	const pieces = buildings.filter(({ ring }) => Math.abs(area(ring)) < size * 1.5);
	const heights = new Map<number, number>();
	let covered = 0;
	for (const corner of corners) {
		const piece = pieces.find(({ ring }) => contains(ring, corner));
		if (!piece) continue;
		covered++;
		heights.set(piece.height, (heights.get(piece.height) ?? 0) + 1);
	}
	if (covered < corners.length * 0.6) return null;
	return [...heights].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
