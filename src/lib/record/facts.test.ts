import { expect, test } from 'vitest';
import type { Facility } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import { coordinates, facts, osmLink, sharedPoint, shortUrl, sourceLabel } from './facts.ts';

const osm = { source: 'https://www.openstreetmap.org/relation/6125296', accessed: '2026-12-27' };
const list = {
	source: 'https://www.digitalrealty.com/data-centers/emea/stockholm',
	accessed: '2026-12-27'
};
/** Part of a published record. */
const record: Facility = {
	id: 1381,
	slug: 'digital-realty-stockholm-sto1-sto5-1381',
	kind: 'site',
	name: [
		{ value: 'Digital Realty Stockholm STO1-STO5', ...osm },
		{ value: 'Digital Realty STO1', ...list }
	],
	operator: [{ value: 'Digital Realty', ...list }],
	operatorQid: 'Q5275969',
	address: [],
	city: [{ value: 'Kista', ...list }],
	country: 'SE',
	status: [{ value: 'operating', ...list }],
	capacityMw: [],
	website: [{ value: 'https://www.digitalrealty.com/', ...osm }],
	location: { position: [17.916579, 59.422135], precision: 'building', ...osm },
	footprint: null,
	refs: ['osm:relation/6125296', 'curated:digital-realty/sto1'],
	checked: '2026-12-27',
	removed: null
};
const site: Site = {
	id: 1381,
	name: 'Digital Realty Stockholm STO1-STO5',
	operator: null,
	city: null,
	country: 'SE',
	status: 'operating',
	precision: 'building',
	position: [17.916579, 59.422135]
};

const rowOf = (rows: ReturnType<typeof facts>, label: string) =>
	rows.find((row) => row.label === label);

test('sources are named by what a reader knows them as', () => {
	expect(sourceLabel('https://www.openstreetmap.org/way/1')).toBe('OpenStreetMap');
	expect(sourceLabel('https://www.wikidata.org/wiki/Q1')).toBe('Wikidata');
	expect(sourceLabel('https://www.digitalrealty.com/data-centers')).toBe('digitalrealty.com');
	expect(sourceLabel('https://datacentreinfo.com/neutradc-surabaya/')).toBe('Data Centre Info');
	expect(sourceLabel('https://www.datacenters.com/providers/equinix')).toBe('Datacenters.com');
	// Not every address that mentions a source is that source.
	expect(sourceLabel('https://openstreetmap.org.example.com/')).toBe(
		'openstreetmap.org.example.com'
	);
	expect(shortUrl('https://www.digitalrealty.com/data-centers/')).toBe(
		'digitalrealty.com/data-centers'
	);
});

test('coordinates are no more exact than the location', () => {
	const position: Site['position'] = [-73.567143, -45.502584];
	expect(coordinates(position, 'building')).toEqual({
		text: '45.50258°\u00a0S, 73.56714°\u00a0W',
		decimal: '-45.50258, -73.56714'
	});
	expect(coordinates(position, 'city').decimal).toBe('-45.5, -73.57');
	expect(coordinates(position, 'country').decimal).toBe('-45.5, -73.6');
	expect(coordinates([-0.001, -0.001], 'city').decimal).toBe('0, 0');
});

test('the OpenStreetMap link is the element, a position, or nothing', () => {
	const location = {
		position: [17.9, 59.4] as [number, number],
		precision: 'address' as const,
		source: 'https://www.openstreetmap.org/node/7',
		accessed: '2026-12-27'
	};
	expect(osmLink({ location, refs: ['osm:way/5', 'osm:node/7'] })).toBe(
		'https://www.openstreetmap.org/node/7'
	);
	const byPosition = 'https://www.openstreetmap.org/?mlat=59.4&mlon=17.9#map=17/59.4/17.9';
	// The node behind this position is an address point, not the data center.
	expect(osmLink({ location, refs: ['curated:cologix/mtl1'] })).toBe(byPosition);
	const city = { ...location, precision: 'city' as const };
	expect(osmLink({ location: city, refs: ['curated:bdx/tpe2'] })).toBeNull();
	expect(osmLink({ location: city, refs: ['osm:way/5'] })).toBe(
		'https://www.openstreetmap.org/way/5'
	);
});

const cite = ({ source, accessed }: { source: string; accessed: string }) => ({
	url: source,
	accessed
});

test('the first claim is displayed and the others keep their dated sources', () => {
	expect(rowOf(facts(site, record), 'Name')).toEqual({
		label: 'Name',
		text: 'Digital Realty Stockholm STO1-STO5',
		sources: [cite(osm)],
		others: [{ text: 'Digital Realty STO1', sources: [cite(list)] }]
	});
});

test('an area is credited to whoever placed the site in it, its center to the map source', () => {
	const place = 'https://www.wikidata.org/wiki/Q25990';
	const location = { ...record.location, precision: 'city' as const, source: place };
	const vagueSite: Site = { ...site, precision: 'city' };
	const rows = facts(vagueSite, { ...record, location });
	expect(rowOf(rows, 'Precision')).toMatchObject({ sources: [cite(list)] });
	expect(rowOf(rows, 'Area center')).toMatchObject({
		sources: [{ url: place, accessed: record.location.accessed }]
	});
	expect(rowOf(rows, 'Coordinates')).toBeUndefined();
	const guessed = facts(vagueSite, { ...record, location: { ...location, source: osm.source } });
	expect(rowOf(guessed, 'Rough point')).toMatchObject({ sources: [cite(osm)] });
	const cityless = facts(vagueSite, { ...record, location, city: [] });
	expect(rowOf(cityless, 'Precision')).toMatchObject({ sources: [cite(osm)] });
	expect(rowOf(facts(site, record), 'Precision')).toMatchObject({ sources: [cite(osm)] });
});

test('a fact without a source is told apart from one that has not loaded', () => {
	const before = facts(site, null);
	expect(rowOf(before, 'Operator')).toEqual({ label: 'Operator', missing: 'none' });
	expect(rowOf(before, 'Address')).toEqual({ label: 'Address', missing: 'loading' });
	expect(rowOf(before, 'Country')).toMatchObject({ text: 'Sweden' });
	expect(rowOf(facts(site, record), 'Address')).toEqual({ label: 'Address', missing: 'none' });
});

test('claims that read the same are one claim with both sources', () => {
	const website = [
		{ value: 'https://example.com/a', ...osm },
		{ value: 'https://www.example.com/a/', ...list },
		{ value: 'https://example.com/b', ...list }
	];
	expect(rowOf(facts(site, { ...record, website }), 'Website')).toMatchObject({
		href: 'https://example.com/a',
		sources: [cite(osm), cite(list)],
		others: [{ text: 'example.com/b', sources: [cite(list)] }]
	});
});

test("a directory's extra facts show only when it has them", () => {
	const source = {
		source: 'https://datacentreinfo.com/neutradc-surabaya/',
		accessed: '2026-12-29'
	};
	const rows = facts(site, {
		...record,
		tier: [{ value: 'Tier IV', ...source }],
		technicalSpace: [{ value: '4,000m²', ...source }],
		certifications: [{ value: ['ISO 27001', 'PCI-DSS'], ...source }],
		technical: [{ value: ['2N power', 'CRAC units at N+1'], ...source }],
		datasheet: [{ value: 'https://example.com/factsheet.pdf', ...source }]
	});
	expect(rowOf(rows, 'Tier')).toMatchObject({ text: 'Tier IV', sources: [cite(source)] });
	expect(rowOf(rows, 'Technical space')).toMatchObject({ text: '4,000m²' });
	expect(rowOf(rows, 'Certifications')).toMatchObject({ text: 'ISO 27001; PCI-DSS' });
	expect(rowOf(rows, 'Technical details')).toMatchObject({
		text: '2N power; CRAC units at N+1'
	});
	expect(rowOf(rows, 'Datasheet')).toMatchObject({
		text: 'example.com/factsheet.pdf',
		href: 'https://example.com/factsheet.pdf'
	});
	expect(rowOf(facts(site, record), 'Tier')).toBeUndefined();
});

test('a mirrored datasheet adds its local R2 copy link', () => {
	const datasheet = [{ value: 'https://example.com/factsheet.pdf', ...list }];
	const mirrored = facts(
		site,
		{ ...record, datasheet },
		{
			'https://example.com/factsheet.pdf': '/datasheets/abc-factsheet.pdf'
		}
	);
	expect(rowOf(mirrored, 'Datasheet')).toMatchObject({
		href: 'https://example.com/factsheet.pdf',
		mirror: '/datasheets/abc-factsheet.pdf'
	});
	expect(rowOf(facts(site, { ...record, datasheet }), 'Datasheet')).not.toHaveProperty('mirror');
});

test('key facts keep the access date of each source', () => {
	const later = {
		source: 'https://datacentreinfo.com/neutradc-surabaya/',
		accessed: '2026-12-30'
	};
	const rows = facts(site, {
		...record,
		capacityMw: [
			{ value: 42, ...list },
			{ value: 42, ...later }
		],
		pue: [{ value: 1.25, ...later }],
		yearBuilt: [
			{ value: 1987, ...list },
			{ value: 2008, ...later }
		],
		tier: [{ value: 'Tier III', ...later }]
	});
	expect(rowOf(rows, 'Capacity')).toMatchObject({
		sources: [cite(list), cite(later)]
	});
	expect(rowOf(rows, 'PUE')).toMatchObject({ sources: [cite(later)] });
	expect(rowOf(rows, 'Year built')).toEqual({
		label: 'Year built',
		text: '1987',
		sources: [cite(list)],
		others: [{ text: '2008', sources: [cite(later)] }]
	});
	expect(rowOf(rows, 'Tier')).toMatchObject({ sources: [cite(later)] });
});

test('a list of sites only calls their places unpublished when they are', () => {
	const at = (...levels: Site['precision'][]) =>
		sharedPoint(levels.map((precision) => ({ ...site, precision })));
	expect(at('building', 'building')).toEqual({
		heading: '2 sites in one building, Sweden',
		vague: false
	});
	expect(at('address', 'building')).toEqual({
		heading: '2 sites at one address, Sweden',
		vague: false
	});
	expect(at('city', 'country')).toEqual({
		heading: '2 sites at one country point, Sweden',
		vague: true
	});
});
