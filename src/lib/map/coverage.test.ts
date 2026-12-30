import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { coverageData } from './coverage.ts';

const site = (id: number, position: [number, number], rest: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'address',
	position,
	...rest
});

test('coverage counts known values and keeps cells with no value as no data', () => {
	const sites = [
		site(1, [13.4, 52.5], { capacityMw: 10, pue: 1.3, yearBuilt: 2010 }),
		site(2, [13.41, 52.51], { capacityMw: null, pue: 1.4, yearBuilt: null }),
		site(3, [13.4, 52.5])
	];
	const capacity = coverageData(sites, 'capacity', 11);
	expect(capacity.features).toHaveLength(1);
	expect(capacity.features[0]?.properties).toEqual({ total: 3, known: 1, coverage: 1 / 3 });

	const pue = coverageData(sites, 'pue', 11);
	expect(pue.features[0]?.properties).toEqual({ total: 3, known: 2, coverage: 2 / 3 });

	const none = coverageData([site(4, [13.4, 52.5])], 'capacity', 11);
	expect(none.features[0]?.properties).toEqual({ total: 1, known: 0, coverage: 0 });
	expect(none.features[0]?.geometry.type).toBe('Polygon');
});

test('coverage ignores empty input and keeps separate grid cells', () => {
	expect(coverageData([], 'year', 2).features).toEqual([]);
	const cells = coverageData(
		[site(1, [0, 0], { yearBuilt: 2001 }), site(2, [30, 30], { yearBuilt: null })],
		'year',
		0
	);
	expect(cells.features).toHaveLength(2);
	expect(cells.features.map(({ properties }) => properties?.known).sort()).toEqual([0, 1]);
});
