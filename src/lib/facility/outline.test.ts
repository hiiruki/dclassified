import { expect, test } from 'vitest';
import { away } from '#lib/map/footprint.ts';
import { drawOutline, SIZE } from './outline.ts';

/** A building of so many meters, from its southwest corner. */
function rectangle(corner: [number, number], east: number, north: number) {
	const southeast = away(corner, east, 90);
	const northwest = away(corner, north, 0);
	return [corner, southeast, [southeast[0], northwest[1]], northwest, corner];
}
const pairs = (path: string) =>
	[...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(([, x, y]) => [Number(x), Number(y)] as const);

test('a square stays a square far from the equator, and north is up', () => {
	const { path, width, height } = drawOutline([rectangle([25.5, 65], 80, 80)]);
	expect(width).toBeCloseTo(80, 1);
	expect(height).toBeCloseTo(80, 1);
	const [southwest, southeast, northeast] = pairs(path);
	const [x1 = 0, y1 = 0] = southwest ?? [];
	const [x2 = 0] = southeast ?? [];
	const [, y3 = 0] = northeast ?? [];
	expect(x2 - x1).toBeCloseTo(y1 - y3, 0);
	expect(y3).toBeLessThan(y1);
});

test.each([
	[2.3, 2],
	[685, 171],
	[48, 450]
])('%d by %d m fills the drawing and has a scale bar with a round length', (east, north) => {
	const { path, bar } = drawOutline([rectangle([-91.7, 41.9], east, north)]);
	const points = pairs(path);
	const spread = (axis: 0 | 1) => {
		const values = points.map((point) => point[axis]);
		return Math.max(...values) - Math.min(...values);
	};
	expect(Math.max(spread(0), spread(1))).toBeGreaterThan(SIZE * 0.6);
	expect(points.flat().every((value) => value > 0 && value < SIZE)).toBe(true);
	expect(bar.length).toBeGreaterThan(SIZE * 0.1);
	expect(bar.length).toBeLessThan(SIZE * 0.35);
	expect(['1', '2', '5']).toContain(String(bar.meters).replace(/[0.]/g, ''));
	// The bar is as long as it says, measured on the building.
	expect((bar.length / bar.meters) * east).toBeCloseTo(spread(0), 0);
});
