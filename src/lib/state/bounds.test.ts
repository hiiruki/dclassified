import { expect, test } from 'vitest';
import { boundsText, inBounds, readBounds, writeBounds } from './bounds.ts';

test('bounds survive the address and ignore nonsense', () => {
	const params = new URLSearchParams();
	writeBounds(params, { west: -77.5, south: 38.8, east: -76.9, north: 39.2 });
	expect(readBounds(params)).toEqual({
		west: -77.5,
		south: 38.8,
		east: -76.9,
		north: 39.2
	});
	expect(boundsText({ west: 10.123456, south: -20, east: 30, north: 40 })).toBe(
		'10.12346,-20,30,40'
	);
	for (const raw of ['', '1,2,3', '1,2,3,x', '181,0,10,10', '0,95,10,100', '0,10,10,5']) {
		expect(readBounds(new URLSearchParams(raw ? `bbox=${raw}` : ''))).toBeNull();
	}
	writeBounds(params, null);
	expect(params.has('bbox')).toBe(false);
});

test('a site inside the view, including across the antimeridian', () => {
	const site = (position: [number, number]) => ({ position });
	const normal = { west: 10, south: 50, east: 20, north: 60 };
	expect(inBounds(site([15, 55]), normal)).toBe(true);
	expect(inBounds(site([25, 55]), normal)).toBe(false);
	expect(inBounds(site([15, 45]), normal)).toBe(false);

	const wrapped = { west: 170, south: -50, east: -170, north: -10 };
	expect(inBounds(site([179, -20]), wrapped)).toBe(true);
	expect(inBounds(site([-179, -20]), wrapped)).toBe(true);
	expect(inBounds(site([0, -20]), wrapped)).toBe(false);
});
