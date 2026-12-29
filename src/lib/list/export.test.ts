import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { toCsv, toGeoJson } from './export.ts';

const site = (id: number, rest: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: 'Equinix',
	city: 'Oslo',
	country: 'NO',
	status: 'operating',
	precision: 'building',
	position: [10.75, 59.91],
	capacityMw: 12.5,
	pue: 1.3,
	yearBuilt: 2020,
	tier: 'Tier III',
	securityCount: 2,
	...rest
});

test('CSV quotes commas, quotes and newlines and leaves missing facts empty', () => {
	const text = toCsv([
		site(1, { name: 'Oslo, "North"' }),
		site(2, { capacityMw: null, pue: null, yearBuilt: null, tier: null, securityCount: null })
	]);
	const lines = text.trim().split('\n');
	expect(lines[0]).toContain('capacity_mw,pue,year_built,tier,security_facts');
	expect(lines[1]).toContain('"Oslo, ""North"""');
	expect(lines[1]).toContain('59.91,10.75,12.5,1.3,2020,Tier III,2');
	expect(lines[2]).toMatch(/,59\.91,10\.75,,,,,$/);
});

test('GeoJSON uses longitude, latitude and keeps known capacity', () => {
	const collection = toGeoJson([site(1), site(2, { capacityMw: null })]);
	expect(collection.type).toBe('FeatureCollection');
	expect(collection.features[0]?.geometry).toEqual({
		type: 'Point',
		coordinates: [10.75, 59.91]
	});
	expect(collection.features[0]?.properties.capacityMw).toBe(12.5);
	expect(collection.features[1]?.properties.capacityMw).toBeNull();
});
