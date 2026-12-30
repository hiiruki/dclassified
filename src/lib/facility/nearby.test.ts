import { expect, test } from 'vitest';
import type { Facility } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import { distanceMeters, formatMeters, nearbyMap, nearbySites, nearbySitesFrom } from './nearby.ts';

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

const place = (id: number, position: [number, number], rest: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'building',
	position,
	...rest
});

test('nearby sites use exact positions only and keep the closest first', () => {
	const target = place(1, [0, 0]);
	const sites = [
		target,
		place(2, [0.0002, 0]),
		place(3, [0.004, 0]),
		place(4, [0.006, 0]),
		place(5, [0.0001, 0], { precision: 'city' }),
		place(6, [0, 0], { precision: 'address' })
	];
	const found = nearbySites(sites, target);
	expect(found.map(({ site, relation }) => [site.id, relation])).toEqual([
		[6, 'same point'],
		[2, 'within 30 m'],
		[3, 'nearby']
	]);
	expect(found[1]?.meters).toBeGreaterThan(20);
	expect(found[1]?.meters).toBeLessThan(25);
	expect(nearbySites(sites, target, 2)).toHaveLength(2);
});

test('nearest sites from a position sort by straight-line distance and format cleanly', () => {
	const sites = [
		place(1, [0.01, 0]),
		place(2, [0.001, 0]),
		place(3, [0.02, 0], { precision: 'city' })
	];
	const near = nearbySitesFrom(sites, [0, 0], 2);
	expect(near.map(({ site }) => site.id)).toEqual([2, 1]);
	expect(near[0]?.meters).toBeGreaterThan(100);
	expect(near[0]?.meters).toBeLessThan(120);
	expect(formatMeters(420)).toBe('420 m');
	expect(formatMeters(1_250)).toBe('1.3 km');
	expect(formatMeters(125_000)).toBe('125 km');
});

test('a vague target never gets exact neighbour lines', () => {
	const target = place(1, [0, 0], { precision: 'city' });
	expect(nearbySites([target, place(2, [0.0002, 0])], target)).toEqual([]);
});
