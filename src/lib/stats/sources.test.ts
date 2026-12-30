import { expect, test } from 'vitest';
import type { Facility, Status } from '#lib/data/schema.ts';
import { familyOf, summarizeSources } from './sources.ts';

const claim = <T>(value: T, source: string, accessed: string) => [{ value, source, accessed }];

const facility = (id: number, fields: Partial<Facility>): Facility => ({
	id,
	slug: `site-${id}`,
	kind: 'site',
	name: [],
	operator: [],
	operatorQid: null,
	address: [],
	city: [],
	country: 'US',
	status: [],
	capacityMw: [],
	website: [],
	location: {
		position: [-77.5, 39],
		precision: 'address',
		source: 'https://www.openstreetmap.org/node/1',
		accessed: '2026-01-01'
	},
	footprint: null,
	refs: [`osm:node/${id}`],
	checked: '2026-01-01',
	removed: null,
	...fields
});

test('source stats count claims, sites, families and access dates', () => {
	const facilities = [
		facility(1, {
			name: claim('One', 'https://www.openstreetmap.org/node/1', '2026-01-01'),
			operator: claim('Equinix', 'https://equinix.com/one', '2026-01-02'),
			status: [
				...claim<Status>('operating', 'https://www.openstreetmap.org/node/1', '2026-01-01'),
				...claim<Status>('operating', 'https://equinix.com/one', '2026-02-01')
			],
			capacityMw: claim(10, 'https://equinix.com/one', '2026-02-01'),
			location: {
				position: [-77.5, 39],
				precision: 'address',
				source: 'https://www.openstreetmap.org/node/1',
				accessed: '2026-01-01'
			}
		}),
		facility(2, {
			name: claim('Two', 'https://www.wikidata.org/wiki/Q1', '2026-01-03'),
			operator: claim('Equinix', 'https://equinix.com/two', '2026-01-04'),
			status: claim<Status>('operating', 'https://www.wikidata.org/wiki/Q1', '2026-01-03'),
			capacityMw: [],
			location: {
				position: [-77.6, 39],
				precision: 'address',
				source: 'https://www.wikidata.org/wiki/Q1',
				accessed: '2026-01-03'
			}
		})
	];
	const stats = summarizeSources(facilities, '2026-02-01');
	expect(stats).toMatchObject({
		generated: '2026-02-01',
		total: 2,
		totalClaims: 10,
		multiClaimSites: 1,
		domainCount: 3
	});
	expect(stats.families.find(({ key }) => key === 'osm')).toMatchObject({
		claims: 3,
		sites: 1,
		fields: 3,
		latest: '2026-01-01'
	});
	expect(stats.families.find(({ key }) => key === 'operators')).toMatchObject({
		claims: 4,
		sites: 2,
		latest: '2026-02-01'
	});
	expect(stats.fields.find(({ key }) => key === 'status')).toMatchObject({
		sites: 2,
		claims: 3,
		multiClaimSites: 1
	});
	expect(familyOf('https://www.openstreetmap.org/way/1').label).toBe('OpenStreetMap');
	expect(familyOf('https://operator.example/page').label).toBe("Operators' own pages");
});
