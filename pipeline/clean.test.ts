import { expect, test } from 'vitest';
import type { Facility } from '../src/lib/data/schema.ts';
import {
	cleanFactClaims,
	dropImpossible,
	preferOwnCapacity,
	repairCity,
	repairClaims,
	repairText,
	unifyCities
} from './clean.ts';

function facility(capacityMw: { value: number; source: string; accessed: string }[]): Facility {
	return { capacityMw } as unknown as Facility;
}

test('keeps the most trusted claim and drops conflicting directory claims', () => {
	const claims = [
		{ value: 5, source: 'https://www.maincubes.com/ams01/', accessed: '2026-12-31' },
		{ value: 4.7, source: 'https://www.datacentermap.com/x/', accessed: '2026-12-29' },
		{ value: 4, source: 'https://datacentreinfo.com/x/', accessed: '2026-12-29' }
	];
	const site = facility(claims);
	expect(cleanFactClaims([site])).toBe(2);
	expect(site.capacityMw).toEqual([claims[0]]);
});

test('keeps a single claim and ignores fields without claims', () => {
	const claims = [
		{ value: 1.2, source: 'https://www.datacentermap.com/x/', accessed: '2026-12-29' }
	];
	const site = { pue: claims } as unknown as Facility;
	expect(cleanFactClaims([site])).toBe(0);
	expect(site.pue).toEqual(claims);
});

const said = <T>(value: T) => [
	{ value, source: 'https://example.com/list', accessed: '2026-12-29' }
];
const site = (changes: object) =>
	({
		...{ name: [], operator: [], address: [], city: [], capacityMw: [], country: 'BR' },
		status: said('operating'),
		...changes
	}) as unknown as Facility;

test.each([
	['Queen&#39;s Road &amp; Co&nbsp;', "Queen's Road & Co"],
	['M&Uuml;NCHEN <b>Campus</b>', 'MÜNCHEN Campus'],
	['Av. GetÃºlio Vargas', 'Av. Getúlio Vargas'],
	['SÃO PAULO', 'SÃO PAULO'],
	['5 < 6 MW', '5 < 6 MW'],
	['&lt;h2&gt;A new design&lt;/h2&gt;', 'A new design'],
	['sales<at>bahnhof.net', 'sales<at>bahnhof.net'],
	['datov\ufffd centrum', null]
])('text %j', (raw, expected) => {
	expect(repairText(raw)).toBe(expected);
});

test.each([
	['Lisbon, , 2685', 'Lisbon'],
	['Jardim Dom Bosco 04757', 'Jardim Dom Bosco'],
	['43017', null],
	['BAIE-MAHAULT', 'Baie-Mahault'],
	['Praha 10', 'Praha 10'],
	['Washington, D.C.', 'Washington, D.C.']
])('city %j', (raw, expected) => {
	expect(repairCity(raw)).toBe(expected);
});

test('a list read letter by letter is dropped, standards in one item are split', () => {
	const broken = site({
		technical: said(['P', 'o', 'w', 'e', 'r']),
		certifications: said(['ISO 9001, PCI DSS, OSPAR, LEED (Gold, 2020)', 'Approved DC, 3 Star'])
	});
	repairClaims([broken]);
	expect(broken.technical).toEqual([]);
	expect(broken.certifications?.[0]?.value).toEqual([
		...['ISO 9001', 'PCI DSS', 'OSPAR', 'LEED (Gold, 2020)'],
		'Approved DC, 3 Star'
	]);
});

test('a description or address that says nothing is dropped, the next claim is shown', () => {
	const empty = site({
		address: [...said('Undisclosed location., London'), ...said('37 Acton Rd, London')],
		description: [
			...said('Please visit the website of GDS for further details about GDS SH9.'),
			...said('Please pass the captcha check to continue'),
			...said('Has 20 MW. Please see the profile for further details.')
		]
	});
	repairClaims([empty]);
	expect(empty.address.map(({ value }) => value)).toEqual(['37 Acton Rd, London']);
	expect(empty.description?.map(({ value }) => value)).toEqual(['Has 20 MW.']);
});

test('facts that cannot be true are dropped', () => {
	const open = site({ yearBuilt: said(2028), pue: said(1), capacityMw: said(2027) });
	const planned = site({ status: said('planned'), yearBuilt: said(2012), capacityMw: said(2000) });
	const fine = site({ yearBuilt: said(2026), pue: said(1.2) });
	dropImpossible([open, planned, fine], 2026);
	expect([open.yearBuilt, open.pue, open.capacityMw]).toEqual([[], [], []]);
	expect([planned.yearBuilt, planned.capacityMw]).toEqual([[], said(2000)]);
	expect([fine.yearBuilt, fine.pue]).toEqual([said(2026), said(1.2)]);
});

test('a text on the sites of four operators describes none of them', () => {
	const names = ['Equinix', 'Telehouse', 'Cogent', 'Lumen'];
	const sites = names.map((name) =>
		site({ operator: said(name), description: said('Map of data centers in Denver.') })
	);
	dropImpossible(sites.slice(1), 2026);
	expect(sites[1]?.description).toHaveLength(1);
	dropImpossible(sites, 2026);
	expect(sites[1]?.description).toHaveLength(0);
});

test.each([
	['BR', ['Sao Paulo', 'Sao Paulo', 'São Paulo'], 'São Paulo'],
	['DE', [...Array<string>(10).fill('Wustermark'), 'Wüstermark'], 'Wustermark'],
	['CN', ['ShangHai', 'Shanghai', 'Shanghai'], 'Shanghai'],
	['AU', ['Málaga', 'Malaga'], 'Malaga']
])('a city in %s has one spelling', (country, cities, expected) => {
	const sites = cities.map((city) => site({ country, city: said(city) }));
	unifyCities(sites);
	expect(new Set(sites.map(({ city }) => city[0]?.value))).toEqual(new Set([expected]));
});

test('the capacity of a campus is not that of one of its buildings', () => {
	const claim = <T>(value: T, source: string) => ({ value, source, accessed: '2026-12-29' });
	const capacityMw = () => [claim(143.2, 'campus'), claim(1.8, 'building')];
	const listed = [claim('Centersquare IAD1', 'campus'), claim('Csquare IAD1-A', 'building')];
	const building = site({ name: [claim('IAD1-A', 'osm'), ...listed], capacityMw: capacityMw() });
	const campus = site({ name: [claim('IAD1', 'osm'), ...listed], capacityMw: capacityMw() });
	preferOwnCapacity([building, campus]);
	expect(building.capacityMw.map(({ value }) => value)).toEqual([1.8, 143.2]);
	expect(campus.capacityMw.map(({ value }) => value)).toEqual([143.2, 1.8]);
});
