import { expect, test } from 'vitest';
import type { Facility } from '#lib/data/schema.ts';
import { heading, title, whatItIs, whereItIs } from './words.ts';

const claim = <T>(value: T) => [{ value, source: 'https://a.b/', accessed: '2026-12-27' }];
const facility = (rest: Partial<Facility>, precision: Facility['location']['precision']) =>
	({
		id: 1,
		slug: 'x-1',
		kind: 'site',
		name: [],
		operator: [],
		operatorQid: null,
		address: [],
		city: [],
		country: 'US',
		status: claim('operating'),
		capacityMw: [],
		website: [],
		location: { position: [0, 0], precision, source: 'https://a.b/', accessed: '2026-12-27' },
		footprint: null,
		refs: ['osm:way/1'],
		checked: '2026-12-27',
		removed: null,
		...rest
	}) as Facility;

test('a site nobody names is told apart by operator and address', () => {
	expect(heading(facility({}, 'building'))).toBe('Unnamed data center in the United States');
	const known = { operator: claim('Google'), city: claim('Hamina'), country: 'FI' };
	expect(heading(facility(known, 'building'))).toBe(
		'Unnamed data center of Google in Hamina, Finland'
	);
	const address = claim('Tie 1, 49400 Hamina');
	expect(heading(facility({ ...known, address }, 'building'))).toBe(
		'Unnamed data center of Google at Tie 1, 49400 Hamina, Finland'
	);
});

test.each([
	['Equinix SG1', 'Singapore', 'SG', 'Equinix SG1, Singapore'],
	['Equinix Singapore', 'Singapore', 'SG', 'Equinix Singapore'],
	['Google Hamina, Finland', 'Hamina', 'FI', 'Google Hamina, Finland'],
	['KIO Mexico City', 'Mexico City', 'MX', 'KIO Mexico City, Mexico'],
	['BDx HKG9', 'Hong Kong', 'HK', 'BDx HKG9, Hong Kong SAR China'],
	// "Ede" is in "Sweden", but not as a word.
	['Sweden Hosting', 'Ede', 'NL', 'Sweden Hosting, Ede, Netherlands']
])('%s in %s says each place once', (name, city, country, expected) => {
	const site = facility({ name: claim(name), city: claim(city), country }, 'address');
	expect(title(site)).toBe(expected);
});

test('the sentences follow status, kind and what is missing', () => {
	const operator = claim('Equinix, Inc.');
	expect(whatItIs(facility({ name: claim('DC1'), operator }, 'building'))).toBe(
		'This is a data center in the United States, operated by Equinix, Inc.'
	);
	expect(whatItIs(facility({ status: claim('construction'), operator }, 'building'))).toBe(
		'This is a data center under construction in the United States, with Equinix, Inc. as its operator. The sources do not give its name.'
	);
	expect(whatItIs(facility({ status: claim('planned'), capacityMw: claim(1200) }, 'address'))).toBe(
		'This is a planned data center in the United States. The sources give neither its name nor its operator. Its capacity is published as 1,200 MW.'
	);
	const region = facility({ kind: 'region', name: claim('fsn1'), operator }, 'country');
	expect(whatItIs(region)).toContain('is not one data center');
	expect(whatItIs({ ...region, kind: 'site', removed: '2026-12-27' })).toMatch(/^This was listed/);
	expect(whatItIs(region, true)).toMatch(/^fsn1 is a cloud region/);
	expect(whatItIs(facility({ operator }, 'building'), true)).toMatch(/^This is/);
});

test('a guess on the map is not called published', () => {
	expect(whereItIs(facility({ refs: ['osm:node/1'] }, 'city'))).toContain('a guess');
	expect(whereItIs(facility({ refs: ['curated:aws/x'] }, 'city'))).toContain('is published');
	expect(whereItIs(facility({ kind: 'region', refs: ['curated:aws/x'] }, 'city'))).toMatch(
		/^Its buildings are not on record/
	);
	const address = claim('New York Way');
	expect(whereItIs(facility({ refs: ['curated:aws/x'], address }, 'city'))).toMatch(/^The address/);
});
