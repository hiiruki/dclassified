import { expect, test } from 'vitest';
import type { Facility, Precision, Status } from '#lib/data/schema.ts';
import { campusGroups, campusHeading, campusSummary } from './campus.ts';

const claim = <T>(value: T) => [
	{ value, source: 'https://example.com/site', accessed: '2026-01-01' }
];

interface Options {
	lon?: number;
	lat?: number;
	address?: string | null;
	precision?: Precision;
	status?: Status;
	removed?: string | null;
	capacityMw?: number | null;
	operator?: string;
}

const facility = (id: number, options: Options = {}): Facility => ({
	id,
	slug: `site-${id}`,
	kind: 'site',
	name: claim(`Site ${id}`),
	operator: claim(options.operator ?? 'Equinix'),
	operatorQid: null,
	address: options.address === null ? [] : claim(options.address ?? '123 Main St'),
	city: claim('Ashburn'),
	country: 'US',
	status: claim(options.status ?? 'operating'),
	capacityMw: options.capacityMw === null ? [] : claim(options.capacityMw ?? 10),
	website: claim('https://example.com'),
	location: {
		position: [options.lon ?? -77.5, options.lat ?? 39],
		precision: options.precision ?? 'address',
		source: 'https://example.com/site',
		accessed: '2026-01-01'
	},
	footprint: null,
	refs: [`osm:node/${id}`],
	checked: '2026-01-01',
	removed: options.removed ?? null
});

test('exact addresses and same-building points form campus groups', () => {
	const groups = campusGroups([
		facility(1, { lat: 39.0, lon: -77.5, capacityMw: 10 }),
		facility(2, { lat: 39.005, lon: -77.5, capacityMw: 20, operator: 'Digital Realty' }),
		facility(3, { lat: 39.0001, lon: -77.5001, precision: 'building', address: null }),
		facility(4, { lat: 38.0, lon: -77.5, precision: 'city', address: null })
	]);
	expect(groups).toHaveLength(1);
	const [page] = groups;
	if (!page) return;
	expect(page).toMatchObject({
		id: 1,
		slug: 'campus-1',
		address: '123 Main St',
		city: 'Ashburn',
		country: 'US',
		active: 3,
		removedCount: 0,
		operators: ['Digital Realty', 'Equinix'],
		capacityMw: 40,
		capacitySites: 3
	});
	expect(page.sites.map(({ id }) => id)).toEqual([1, 2, 3]);
	expect(campusHeading(page)).toBe('Sites at 123 Main St');
	expect(campusSummary(page)).toContain('40 MW published capacity');
});

test('removed members stay in the group but not in active totals', () => {
	const [group] = campusGroups([
		facility(10, { lat: 39, lon: -77.5, capacityMw: 3 }),
		facility(11, { lat: 39.001, lon: -77.5, capacityMw: 5, removed: '2026-02-01' }),
		facility(12, { lat: 39.002, lon: -77.5, capacityMw: 7 })
	]);
	expect(group).toMatchObject({
		slug: 'campus-10',
		active: 2,
		removedCount: 1,
		capacityMw: 10,
		capacitySites: 2
	});
	expect(group?.sites.map(({ id, removed }) => [id, removed])).toEqual([
		[10, null],
		[12, null],
		[11, '2026-02-01']
	]);
});
