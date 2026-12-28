import { describe, expect, it } from 'vitest';
import { away, circle, grow, heightOf, type Ring, reach } from './footprint.ts';

const center: [number, number] = [-77.46, 39];
/** Corners in meters from the center, counterclockwise. */
const building = (corners: [number, number][]): Ring => {
	const ring = corners.map(([x, y]) => away(away(center, x, 90), y, 0));
	return [...ring, ring[0] as [number, number]];
};
const hall = building([
	[-100, -40],
	[100, -40],
	[100, 40],
	[-100, 40]
]);

describe('reach', () => {
	it('measures to the farthest corner of all rings', () => {
		const annex = building([
			[150, 0],
			[200, 0],
			[200, 10]
		]);
		expect(reach(center, [hall])).toBeCloseTo(Math.hypot(100, 40), 0);
		expect(reach(center, [hall, annex])).toBeCloseTo(Math.hypot(200, 10), 0);
		expect(reach(center, [circle(center, 80)])).toBeCloseTo(80, 0);
	});
});

describe('grow', () => {
	it.each([
		['counterclockwise', hall],
		['clockwise', hall.toReversed()]
	])('moves the walls of a %s ring by the distance', (_, ring) => {
		expect(reach(center, [grow(ring, 10)])).toBeCloseTo(Math.hypot(110, 50), 0);
		expect(reach(center, [grow(ring, -10)])).toBeCloseTo(Math.hypot(90, 30), 0);
	});

	it('survives a repeated corner and returns a closed ring', () => {
		const grown = grow([hall[0] as [number, number], ...hall], 1);
		expect(grown.at(-1)).toEqual(grown[0]);
		expect(grown.flat().every(Number.isFinite)).toBe(true);
	});
});

describe('heightOf', () => {
	const west = building([
		[-100, -40],
		[0, -40],
		[0, 40],
		[-100, 40]
	]);
	const east = building([
		[0, -40],
		[100, -40],
		[100, 40],
		[0, 40]
	]);

	it('takes the height of the same building, also when a tile edge cuts it', () => {
		expect(heightOf([hall], [{ height: 12, ring: hall }])).toBe(12);
		const pieces = [west, east].map((ring) => ({ height: 9, ring }));
		expect(heightOf([hall], pieces)).toBe(9);
	});

	it('does not borrow the height of a neighbor, a block or a part', () => {
		expect(heightOf([hall], [])).toBeNull();
		expect(heightOf([hall], [{ height: 30, ring: grow(hall, 60) }])).toBeNull();
		expect(heightOf([hall], [{ height: 30, ring: west }])).toBeNull();
	});
});
