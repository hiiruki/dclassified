import { describe, expect, it } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { siteMarkers } from './markers.ts';

const site = (id: number, more: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'SG',
	status: 'operating',
	precision: 'building',
	position: [103.8, 1.3],
	...more
});

describe('siteMarkers', () => {
	it('groups every shared point, so that each site can be chosen', () => {
		const sites = [
			site(1),
			site(2),
			site(3, { precision: 'address', position: [106.8, -6.2] }),
			site(4, { precision: 'city', position: [2, 48] }),
			site(5, { precision: 'city', position: [2, 48] }),
			site(6, { precision: 'country', position: [2, 48] })
		];
		const { collection, points, at } = siteMarkers(sites);
		const { features } = collection;
		expect(features.map((f) => f.properties.count)).toEqual([2, 1, 3]);
		expect(features.map((f) => f.properties.precision)).toEqual(['building', 'address', 'country']);
		expect(features.map((f) => f.id)).toEqual([1, 3, 4]);
		expect([...points.values()].map((point) => point.sites.map(({ id }) => id))).toEqual([
			[1, 2],
			[3],
			[4, 5, 6]
		]);
		expect(at(site(9, { position: [2, 48] }))?.id).toBe(4);
		expect(at(site(9, { position: [0, 0] }))).toBeUndefined();
	});

	it('gives a group no name, its vaguest precision and its most advanced status', () => {
		const { features } = siteMarkers([
			site(1, { precision: 'city', status: 'planned' }),
			site(2, { precision: 'country', status: 'construction' })
		]).collection;
		expect(features[0]?.properties).toEqual({
			name: null,
			precision: 'country',
			status: 'construction',
			count: 2,
			capacity: 0,
			knownCapacity: 0
		});
	});

	it('adds known capacity to a marker and its group', () => {
		const { features } = siteMarkers([
			site(1, { capacityMw: 12.5 }),
			site(2, { capacityMw: 7.5 }),
			site(3, { capacityMw: null, position: [0, 0] })
		]).collection;
		expect(features[0]?.properties).toMatchObject({
			count: 2,
			capacity: 20,
			knownCapacity: 2
		});
		expect(features[1]?.properties).toMatchObject({ capacity: 0, knownCapacity: 0 });
	});

	it('shortens long names and keeps missing ones missing', () => {
		const { features } = siteMarkers([
			site(1, { name: 'x'.repeat(80) }),
			site(2, { name: null, position: [0, 0] })
		]).collection;
		expect(features[0]?.properties.name).toHaveLength(48);
		expect(features[1]?.properties.name).toBeNull();
	});
});
