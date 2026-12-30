import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { capacityData, capacityLayers } from './capacity.ts';

const site = (id: number, rest: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'address',
	position: [13.4, 52.5],
	...rest
});

test('capacity circles only include sites with a published value', () => {
	const data = capacityData([
		site(1, { capacityMw: 12 }),
		site(2, { capacityMw: null }),
		site(3),
		site(4, { capacityMw: 0 })
	]);
	expect(data.features).toEqual([
		{
			type: 'Feature',
			id: 1,
			geometry: { type: 'Point', coordinates: [13.4, 52.5] },
			properties: { mw: 12 }
		}
	]);
	expect(capacityData([]).features).toEqual([]);
	expect(capacityLayers[0]?.type).toBe('circle');
});
