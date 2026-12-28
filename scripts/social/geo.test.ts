import { describe, expect, it } from 'vitest';
import { decodeRing, encodeRing, frameOf, type LonLat, type Ring, STAGE } from './geo.ts';

const box = (west: number, south: number, east: number, north: number): Ring => [
	[west, south],
	[east, south],
	[east, north],
	[west, north]
];
const onStage = (frame: ReturnType<typeof frameOf>, point: LonLat): boolean => {
	const { x, y, visible } = frame.toPixel(point);
	const inWidth = x >= STAGE.x - 1 && x <= STAGE.x + STAGE.width + 1;
	return visible && inWidth && y >= STAGE.y - 1 && y <= STAGE.y + STAGE.height + 1;
};

describe('encodeRing', () => {
	it('keeps every point, on both sides of zero', () => {
		const ring: Ring = [
			[179.999, -89.5],
			[-180, 0],
			[-0.001, 0.001],
			[12.345, 67.891]
		];
		expect(decodeRing(encodeRing(ring))).toEqual(ring);
	});
});

describe('frameOf', () => {
	const mainland = box(-120, 30, -75, 48);

	it('leaves out a distant part with hardly any sites', () => {
		const sites = Array.from({ length: 100 }, (): LonLat => [-100, 40]);
		const frame = frameOf([mainland, box(-160, 60, -140, 70)], [...sites, [-150, 65]]);
		expect(onStage(frame, [-120, 30])).toBe(true);
		expect(onStage(frame, [-150, 65])).toBe(false);
	});

	it('shows every site of a country with few, also off its drawn land', () => {
		const frame = frameOf([mainland], [[-140, 25]]);
		expect(onStage(frame, [-140, 25])).toBe(true);
		expect(onStage(frame, [-75, 48])).toBe(true);
	});

	it('is not torn apart by the antimeridian', () => {
		const frame = frameOf([box(177, -19, 180, -16), box(-180, -19, -178, -16)], []);
		expect(onStage(frame, [178, -17])).toBe(true);
		expect(onStage(frame, [-179, -17])).toBe(true);
		expect(frame.pixel).toBeLessThan(0.02);
	});
});
