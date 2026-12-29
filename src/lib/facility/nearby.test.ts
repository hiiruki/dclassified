import { expect, test } from 'vitest';
import type { Facility } from '#lib/data/schema.ts';
import { distanceMeters, nearbyMap } from './nearby.ts';

const source = { source: 'https://example.com/listing', accessed: '2026-12-29' };
const facility = (
	id: number,
	position: [number, number],
	rest: Partial<Facility> = {}
): Facility => ({
	id,
	slug: `site-${id}`,
	kind: 'site',
	name: [{ value: `Site ${id}`, ...source }],
	operator: [{ value: 'Equinix', ...source }],
	operatorQid: null,
	address: [],
	city: [],
	country: 'NO',
	status: [{ value: 'operating', ...source }],
	capacityMw: [],
	website: [],
	location: { position, precision: 'address', ...source },
	footprint: null,
	refs: [`osm:node/${id}`],
	checked: '2026-12-29',
	removed: null,
	...rest
});

test('distance is in metres and known sites are grouped', () => {
	expect(distanceMeters([10.75, 59.91], [10.75, 59.91])).toBe(0);
	const one = facility(1, [10.75, 59.91]);
	const two = facility(2, [10.7502, 59.9102]);
	const far = facility(3, [11.5, 59.91]);
	const map = nearbyMap([one, two, far]);
	expect(map.get(1)?.[0]?.facility.id).toBe(2);
	expect(map.get(1)?.[0]?.relation).toBe('same building');
	expect(map.get(3)).toBeUndefined();
});

test('the same address wins over a nearby point and city-level sites are not guessed', () => {
	const one = facility(1, [10.75, 59.91], {
		address: [{ value: 'Storgata 1, Oslo', ...source }]
	});
	const two = facility(2, [10.752, 59.911], {
		address: [{ value: 'Storgata 1, Oslo', ...source }]
	});
	const city = facility(3, [10.75, 59.91], { location: { ...one.location, precision: 'city' } });
	const map = nearbyMap([one, two, city]);
	expect(map.get(1)?.[0]).toMatchObject({ facility: { id: 2 }, relation: 'same address' });
	expect(map.get(3)).toBeUndefined();
});
