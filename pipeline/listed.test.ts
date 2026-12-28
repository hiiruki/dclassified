import { expect, test } from 'vitest';
import type { CuratedFile } from '../src/lib/data/schema.ts';
import { readCurated } from './curated.ts';
import { dedupe } from './dedupe.ts';
import listedFixture from './fixtures/listed.json' with { type: 'json' };
import fixture from './fixtures/osm.json' with { type: 'json' };
import { compareCodes, compareOperators, compareSiteNames, siteCodes } from './identity.ts';
import { normalize, type OsmElement } from './normalize.ts';
import { isAtAddress, streetOf } from './street.ts';

type Entry = CuratedFile['entries'][number];

const { records, qids } = normalize(
	[...listedFixture, ...fixture] as unknown as OsmElement[],
	'2026-12-27',
	() => 'NL'
);
const pick = (...ids: string[]) =>
	records.filter(({ draft }) => ids.includes(draft.refs[0]?.slice('osm:'.length) ?? ''));

const SG1 = 'way/152283280';
const SG3 = 'way/380519866';
const JB1_EAST = 'way/823191092';
const JB1_WEST = 'way/823191093';
const LON2 = 'way/81633882';
const LON3 = 'way/1493499783';

/** A listed site this many meters north of a mapped one. */
function list(near: string, north: number, operator: string, ...entries: Partial<Entry>[]) {
	const [lon, lat] = pick(near)[0]?.draft.location.position ?? [0, 0];
	const file = {
		operator,
		entries: entries.map((entry, i) => ({
			key: `site-${i}`,
			kind: 'site' as const,
			name: operator,
			country: 'NL',
			status: 'operating' as const,
			precision: 'address' as const,
			position: [lon, lat + north / 111_195] as [number, number],
			positionSource: 'https://example.com/map',
			source: 'https://example.com/',
			accessed: '2026-12-20',
			...entry
		}))
	};
	return readCurated('listed', file, qids);
}
const pairs = (reviews: { a: string; b: string }[]) => reviews.map(({ a, b }) => [a, b]);

test('site code: the mapped site gives place and outline, the operator the displayed words', () => {
	const { sites, reviews } = dedupe([
		...pick(SG1, SG3),
		...list(SG3, 1500, 'Equinix, Inc.', {
			name: 'Singapore SG3',
			address: '26A Ayer Rajah Crescent, Singapore 139963'
		})
	]);
	expect(sites.map(({ refs }) => refs)).toEqual([
		[`osm:${SG1}`],
		[`osm:${SG3}`, 'curated:listed/site-0']
	]);
	const mapped = pick(SG3)[0]?.draft;
	expect(sites[1]).toMatchObject({
		location: mapped?.location,
		footprint: mapped?.footprint,
		operatorQid: 'Q851641'
	});
	expect(sites[1]?.name.map(({ value }) => value)).toEqual([
		'Singapore SG3',
		'Equinix Data Center SG3'
	]);
	expect(sites[1]?.address[0]?.source).toBe('https://example.com/');
	expect(reviews).toEqual([]);
});

test('site code: beyond 2 km it is another site', () => {
	const far = list(SG3, 2500, 'Equinix', { name: 'Equinix SG3' });
	expect(dedupe([...pick(SG3), ...far]).sites).toHaveLength(2);
});

test('site code: two candidates are left for a person', () => {
	const { sites, reviews } = dedupe([
		...pick(JB1_EAST, JB1_WEST),
		...list(JB1_EAST, 400, 'Teraco', { name: 'Teraco JB1' })
	]);
	expect(sites).toHaveLength(3);
	expect(pairs(reviews)).toEqual([
		['curated:listed/site-0', `osm:${JB1_EAST}`],
		['curated:listed/site-0', `osm:${JB1_WEST}`]
	]);
});

test('two listed sites never share one mapped site', () => {
	const { sites, reviews } = dedupe([
		...pick(SG3),
		...list(SG3, 10, 'Equinix', { name: 'Equinix SG3' }, { name: 'SG3 Annex' })
	]);
	expect(sites).toHaveLength(3);
	expect(reviews).toHaveLength(2);
});

test('a site sold to another operator goes to review', () => {
	const { sites, reviews } = dedupe([
		...pick(LON2),
		...list(LON2, 300, 'Another Company', { name: 'Another LON-2' })
	]);
	expect(sites).toHaveLength(2);
	expect(reviews).toMatchObject([{ reason: 'same site code nearby, different operator' }]);
});

test('street address: abbreviated, 400 m off and next to its neighbor', () => {
	const address = '110 Buckingham Ave., Slough SL1 4PF, United Kingdom';
	const { sites } = dedupe([
		...pick(LON2, LON3),
		...list(LON2, 400, 'Iron Mountain', { name: 'Iron Mountain Slough', address })
	]);
	expect(sites.map(({ refs }) => refs)).toEqual([
		[`osm:${LON2}`, 'curated:listed/site-0'],
		[`osm:${LON3}`]
	]);
});

test('street address: another site code at the same address is not merged', () => {
	const { sites, reviews } = dedupe([
		...pick(LON2),
		...list(LON2, 0, 'Iron Mountain', {
			name: 'Iron Mountain LON-9',
			address: '110 Buckingham Avenue, Slough'
		})
	]);
	expect(sites).toHaveLength(2);
	expect(reviews).toHaveLength(1);
});

test('place: beside the only building of the operator, not beside one of two', () => {
	const beside = list(LON3, 60, 'Iron Mountain', { name: 'Iron Mountain Slough' });
	expect(dedupe([...pick(LON3), ...beside]).sites).toHaveLength(1);
	const between = dedupe([...pick(LON2, LON3), ...beside]);
	expect(between.sites).toHaveLength(3);
	expect(between.reviews).toHaveLength(2);
});

test('place: inside a building of another operator', () => {
	const { sites, reviews } = dedupe([
		...pick(SG1),
		...list(SG1, 0, 'Another Company', { name: 'Another Site' })
	]);
	expect(sites).toHaveLength(2);
	expect(reviews).toMatchObject([
		{ distanceM: 0, reason: 'listed address inside, different operator' }
	]);
});

test('city: a code finds the site, without one a person decides', () => {
	const city = { precision: 'city' as const };
	const withCode = list(SG3, 12_000, 'Equinix', { ...city, name: 'Equinix SG3' });
	expect(dedupe([...pick(SG1, SG3), ...withCode]).sites[1]).toMatchObject({
		refs: [`osm:${SG3}`, 'curated:listed/site-0'],
		location: { precision: 'building' }
	});
	const without = list(SG3, 12_000, 'Equinix', { ...city, name: 'Equinix Singapore' });
	const { sites, reviews } = dedupe([...pick(SG3), ...without]);
	expect([sites.length, reviews.length]).toEqual([2, 1]);
	const other = list(SG3, 12_000, 'Equinix', { ...city, name: 'Equinix SG9' });
	expect(dedupe([...pick(SG3), ...other])).toMatchObject({ reviews: [], merged: 0 });
});

test('a listed point does not turn the area around one building into a campus', () => {
	const area = 'relation/9474864';
	const { sites, campuses } = dedupe([
		...pick(area, 'way/186515922'),
		...list('way/186515922', 0, 'Google', { name: 'Google Lenoir, North Carolina' })
	]);
	expect(campuses).toEqual([]);
	expect(sites).toHaveLength(1);
	expect(sites[0]?.refs).toHaveLength(3);
});

test('a short form of the operator is known by its Wikidata item', () => {
	const [listed] = list(SG3, 0, 'QTS Data Centers', {});
	const [mapped] = pick('way/1465196735');
	expect(mapped?.draft.operator[0]?.value).toBe('Quality Technology Services');
	expect(listed && mapped && compareOperators(listed, mapped)).toBe('same');
});

test.each([
	[
		['Equinix AMS01', 'LON-1'],
		['ams1', 'lon1']
	],
	[['SGP 1', 'Phase 2', 'Level 3'], ['sgp1']],
	[['Campus MIL01 - DC10'], ['mil1', 'dc10']],
	[['Digital Realty AAL01-02'], ['aal1-02']],
	[['8100 Boone Boulevard', 'Interxion'], []]
])('codes in %j', (labels, codes) => {
	expect(siteCodes(labels)).toEqual(codes);
});

test.each([
	['LON-1', 'LON1', 'same'],
	['JB1 East', 'JB1 West', 'conflict'],
	['MIL01 DC10', 'MIL01 DC05', 'conflict'],
	['MIL01', 'MIL01 DC05', 'campus'],
	['NVA1', 'NVA1/NVA2/NVA3', 'covered'],
	['STO3', 'Stockholm STO1-STO5', 'covered'],
	['FRA03', 'FRA03A', 'overlap'],
	['JB1+JB3', 'JB3', 'overlap'],
	['FRA7', 'FRA VII', 'same'],
	['SYD10', 'Erskine Park 1', 'unclear'],
	['San Antonio III', 'San Antonio IV', 'conflict'],
	['北九州データセンター3号棟', '北九州データセンター2号棟', 'conflict'],
	['8100 Boone Boulevard', 'IAD10', 'none'],
	['LN-1 Croydon', 'South London', 'none']
])('%s and %s: %s', (a, b, expected) => {
	const site = (name: string) => ({ labels: [name], operatorKeys: [] });
	expect(compareCodes(site(a), site(b))).toBe(expected);
});

test.each([
	['Science Park', '610', 'Science Park 610, 1098 XH Amsterdam', true],
	['Science Park', '610', 'Science Park 616, 1098 XH Amsterdam', false],
	['South Ellis Street', '2335', '2335 S. Ellis St, Chandler, AZ', true],
	['Weismüllerstraße', '19', 'Weismüllerstr. 19, 60314 Frankfurt', true],
	['Rue Galilée', '11;15', '15 rue Galilée, Ivry-sur-Seine', true],
	['Sheppard Street', '34-42', '34-42 Sheppard St', true],
	['Hayden Road', '1', '11 Hayden Road', false]
])('%s %s is at %s: %s', (street, number, value, expected) => {
	const address = [{ value, source: 'https://example.com/', accessed: '2026-12-27' }];
	expect(isAtAddress(address, streetOf(street, number))).toBe(expected);
});

// Real entries of operators' lists that an earlier version doubled or put in the wrong place.

const refsOf = (...parts: Parameters<typeof dedupe>[0][]) =>
	dedupe(parts.flat()).sites.map(({ refs }) => refs);
const byCity = (city: string, name: string, address?: string) => ({
	precision: 'city' as const,
	city,
	name,
	...(address && { address })
});

test.each([
	['CyrusOne SAT3', 'CyrusOne San Antonio III', 'San Antonio', 'same'],
	['CyrusOne SAT5', 'CyrusOne San Antonio IV', 'San Antonio', 'different'],
	['CyrusOne IAD3', 'CyrusOne Ashburn 3', 'Ashburn', 'different'],
	['CyrusOne London 2', 'CyrusOne Building 2', 'London', 'different'],
	['CyrusOne London', 'CyrusOne London', 'London', 'different'],
	['CyrusOne Teleport New York', 'CyrusOne Teleport', 'New York City', 'same'],
	['CyrusOne Zestienhoven 1', 'CyrusOne Rotterdam Zestienhoven 1&2', 'Rotterdam', 'covered']
])('%s and %s in names: %s, %s', (a, b, city, expected) => {
	const site = (name: string) => ({ labels: [name], operatorKeys: ['cyrusone'] });
	expect(compareSiteNames(site(a), site(b), city)).toBe(expected);
});

test('SAT3 is San Antonio III, not II', () => {
	const [two, three] = ['way/509611438', 'way/509611439'];
	const sat3 = list(three, 17_000, 'CyrusOne', byCity('San Antonio', 'CyrusOne SAT3'));
	expect(refsOf(pick(two, three), sat3)).toEqual([
		[`osm:${two}`],
		[`osm:${three}`, 'curated:listed/site-0']
	]);
});

test('one building named for three listed sites is one site and keeps its name', () => {
	const nva = 'way/435324552';
	const entries = ['NVA1', 'NVA2', 'NVA3'].map((code) => ({
		...byCity('Sterling', `CyrusOne ${code}`),
		capacityMw: 10
	}));
	const { sites, matched } = dedupe([...pick(nva), ...list(nva, 2300, 'CyrusOne', ...entries)]);
	expect(sites).toHaveLength(1);
	expect(sites[0]?.name[0]?.value).toBe('CyrusOne NVA1/NVA2/NVA3');
	expect(sites[0]?.capacityMw).toEqual([]);
	expect(matched.code).toBe(3);
});

test('two buildings with the same code stand for the one listed site', () => {
	const phx4 = list('way/1227684020', 5000, 'CyrusOne', byCity('Chandler', 'CyrusOne PHX4'));
	expect(refsOf(pick('way/1227684020', 'way/977653858'), phx4)).toHaveLength(2);
});

test('a site mapped under the former name of the operator is found', () => {
	const paris = list('way/261420854', 60, 'Digital Realty', { name: 'Digital Realty PAR7' });
	expect(refsOf(pick('way/261420854'), paris)).toHaveLength(1);
	const tokyo = list('way/1319184189', 340, 'Digital Realty', { name: 'Digital Realty NRT10' });
	expect(refsOf(pick('way/1319184189'), tokyo)).toHaveLength(1);
});

test('an entry for two sites is not put on one of them', () => {
	const [building, area] = ['way/1109619855', 'way/823111182'];
	const both = list(building, 60, 'Digital Realty', { name: 'Digital Realty JB1+JB3' });
	const { sites, reviews } = dedupe([...pick(building, area), ...both]);
	expect(sites).toHaveLength(2);
	expect(reviews).toHaveLength(1);
});

test('a listed campus is the buildings mapped on it, also when one has its address', () => {
	const mapped = pick('way/42016630', 'way/320306631', 'way/1099624280');
	const par01 = list(
		'way/320306631',
		1500,
		'Data4',
		byCity('Nozay', 'Data4 PAR01', '3, Route de Marcoussis, 91620 Nozay')
	);
	const { sites, campuses } = dedupe([...mapped, ...par01]);
	expect(campuses).toContain('curated:listed/site-0');
	expect(sites.flatMap(({ refs }) => refs)).not.toContain('curated:listed/site-0');
});

test('city: the street address finds the site far from the center', () => {
	const node = 'node/13574591148';
	const entry = byCity('Düsseldorf', 'NorthC Düsseldorf', 'In der Steele 37A, 40559 Düsseldorf');
	expect(refsOf(pick(node), list(node, 7600, 'NorthC', entry))).toHaveLength(1);
	const other = { ...entry, address: 'In der Steele 39, 40559 Düsseldorf' };
	const twoListed = list(node, 7600, 'NorthC', other, { ...entry, name: 'NorthC Düsseldorf 5' });
	expect(refsOf(pick(node), twoListed)).toHaveLength(3);
});

test('street address: a number in one naming scheme does not contradict a code in another', () => {
	const syd10 = list('way/981505633', 0, 'Digital Realty', {
		name: 'Digital Realty SYD10',
		address: '1-12 Templar Road, Erskine Park, NSW 2759'
	});
	expect(refsOf(pick('way/981505633'), syd10)).toHaveLength(1);
});

test('city: the only listed and the only mapped site are one, within 10 km', () => {
	const area = 'way/436766762';
	const entry = byCity('Fredericia', 'Google Fredericia, Denmark');
	const { matched } = dedupe([...pick(area), ...list(area, 6000, 'Google', entry)]);
	expect(matched.only).toBe(1);
	expect(refsOf(pick(area), list(area, 14_000, 'Google', entry))).toHaveLength(2);
	const planned = { ...entry, status: 'planned' as const };
	expect(refsOf(pick(area), list(area, 6000, 'Google', planned))).toHaveLength(2);
	const second = byCity('Fredericia', 'Google Fredericia West');
	expect(refsOf(pick(area), list(area, 6000, 'Google', entry, second))).toHaveLength(3);
});
