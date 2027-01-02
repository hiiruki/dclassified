import { expect, test } from 'vitest';
import type { CuratedFile, DirectoryFile } from '../src/lib/data/schema.ts';
import { readCurated } from './curated.ts';
import { dedupe, distinctNames, sameListing, sharesCode } from './dedupe.ts';
import { readDirectory } from './directories.ts';
import fixture from './fixtures/osm.json' with { type: 'json' };
import { createShape, type LonLat } from './geo.ts';
import { compareNames } from './identity.ts';
import { normalize, type OsmElement } from './normalize.ts';

const { records } = normalize(fixture as unknown as OsmElement[], '2026-12-27', () => 'NL');
const pick = (...ids: string[]) =>
	records.filter(({ draft }) => ids.includes(draft.refs[0]?.slice('osm:'.length) ?? ''));
/** The same fixture elements with some tags replaced. */
const retag = (tags: Record<string, OsmElement['tags']>) =>
	normalize(
		(fixture as unknown as OsmElement[])
			.filter(({ type, id }) => `${type}/${id}` in tags)
			.map((element) => ({
				...element,
				tags: { ...element.tags, ...tags[`${element.type}/${element.id}`] }
			})),
		'2026-12-27',
		() => 'NL'
	).records;
const refs = (...ids: string[]) => dedupe(pick(...ids)).sites.map((site) => site.refs);

function curated(changes: Partial<CuratedFile['entries'][number]>, operator = 'Digital Realty') {
	const entry: CuratedFile['entries'][number] = {
		key: 'ams6',
		kind: 'site',
		name: 'AMS6',
		country: 'NL',
		status: 'construction',
		precision: 'address',
		position: pick('node/2745067310')[0]?.draft.location.position ?? [0, 0],
		positionSource: 'https://example.com/map',
		source: 'https://example.com/ams6',
		accessed: '2026-11-01',
		...changes
	};
	return readCurated('digital-realty', { operator, entries: [entry] }, new Map());
}

test('a point inside a bare building becomes one site with the outline and the name', () => {
	const { sites, merged, reviews } = dedupe(pick('way/269242742', 'node/2745067310'));
	expect(sites).toHaveLength(1);
	expect(sites[0]).toMatchObject({
		refs: ['osm:way/269242742', 'osm:node/2745067310'],
		location: { precision: 'building', source: 'https://www.openstreetmap.org/way/269242742' },
		name: [{ value: 'Digital Realty AMS6' }],
		operatorQid: 'Q5275969'
	});
	expect([merged, reviews]).toEqual([1, []]);
});

test('an area around one building is that site', () => {
	expect(refs('relation/9474864', 'way/186515922')).toEqual([
		['osm:way/186515922', 'osm:relation/9474864']
	]);
});

test('a point next to an outline with the same name joins it, the neighbor stays apart', () => {
	expect(refs('way/1465196735', 'way/1465196736', 'node/11721960464')).toEqual([
		['osm:way/1465196735'],
		['osm:way/1465196736', 'osm:node/11721960464']
	]);
});

test('tenants of one building go to review and stay apart', () => {
	const ids = ['way/156520409', 'node/10910879064', 'node/10910879065'];
	const { sites, reviews } = dedupe(pick(...ids));
	expect(sites).toHaveLength(3);
	expect(reviews.map(({ a, b, distanceM }) => [a, b, distanceM])).toEqual([
		['osm:node/10910879064', 'osm:way/156520409', 0],
		['osm:node/10910879065', 'osm:way/156520409', 0]
	]);
});

test('a different operator is never merged', () => {
	const { sites, reviews } = dedupe(pick('way/68337029', 'node/12760190386'));
	expect(sites).toHaveLength(2);
	expect(reviews[0]?.reason).toContain('different operator');
});

test.each([
	['Campus MIL01 - DC10', 'Campus MIL01 - DC05', 'different'],
	['Teraco JB1 East', 'Teraco JB1 West', 'similar'],
	['Equinix AM3', 'AM3', 'same'],
	['QTS San Antonio 1', 'QTS San Antonio 2', 'different']
])('%s and %s are %s', (a, b, expected) => {
	const labels = (name: string) => ({ labels: [name], operatorKeys: ['teraco', 'equinix', 'qts'] });
	expect(compareNames(labels(a), labels(b))).toBe(expected);
});

test('a shared campus code as reference does not make two buildings one', () => {
	const site = (name: string) => ({ labels: [name, 'MIL01'], operatorKeys: [] });
	expect(compareNames(site('Campus MIL01 - DC10'), site('Campus MIL01 - DC05'))).toBe('different');
});

test.each([
	['status', { landuse: 'construction' }],
	['name', { name: 'Google Stage 4' }]
])('an area with another %s than its one building stays visible', (field, tags) => {
	const name = field === 'name' ? 'Google LNR1' : 'Google Lenoir Data Center';
	const { sites, reviews } = dedupe(retag({ 'relation/9474864': tags, 'way/186515922': { name } }));
	expect(sites).toHaveLength(2);
	expect(reviews).toMatchObject([{ reason: `inside the area, different ${field}` }]);
});

test('the same outline mapped twice is one site', () => {
	const [way] = (fixture as unknown as OsmElement[]).filter(({ id }) => id === 68167898);
	const twice = normalize([way, { ...way, id: 1 }] as OsmElement[], '2026-12-27', () => 'NL');
	expect(dedupe(twice.records)).toMatchObject({ sites: [{}], merged: 1, reviews: [] });
});

test('a building part without a name belongs to the building around it', () => {
	const [way] = (fixture as unknown as OsmElement[]).filter(({ id }) => id === 269242742);
	const [lon, lat] = pick('way/269242742')[0]?.draft.location.position ?? [0, 0];
	const part = (id: number): OsmElement => ({
		type: 'way',
		id,
		geometry: (way?.geometry ?? []).map((point) => ({
			lon: lon + (point.lon - lon) / (id + 1),
			lat: lat + (point.lat - lat) / (id + 1)
		})),
		tags: { 'building:part': 'yes', telecom: 'data_center' }
	});
	const { records } = normalize([way as OsmElement, part(1), part(2)], '2026-12-27', () => 'NL');
	const { sites } = dedupe(records);
	expect(sites).toHaveLength(1);
	expect(sites[0]?.location.precision).toBe('building');
});

test('a tenant does not take over the operator of the campus', () => {
	const { sites } = dedupe(
		retag({
			'way/1333289545': {},
			'way/1454573842': { name: 'CNRS' },
			'way/1454573843': { name: 'Meta Rosemount 2' }
		})
	);
	expect(sites.map(({ operator }) => operator[0]?.value)).toEqual([undefined, 'Meta']);
});

test('a campus is its buildings, which take over the operator it names', () => {
	const { sites, campuses } = dedupe(pick('way/1333289545', 'way/1454573842', 'way/1454573843'));
	expect(campuses).toEqual(['osm:way/1333289545']);
	expect(sites.map((site) => site.refs)).toEqual([['osm:way/1454573842'], ['osm:way/1454573843']]);
	expect(sites[0]?.name).toEqual([]);
	expect(sites[0]?.operator).toMatchObject([
		{ value: 'Meta', source: 'https://www.openstreetmap.org/way/1333289545' }
	]);
});

test('the operator is displayed first, every other claim stays', () => {
	const [site] = dedupe([
		...pick('way/269242742', 'node/2745067310'),
		...curated({ website: 'https://example.com/ams6', capacityMw: 12 })
	]).sites;
	expect(site?.status.map(({ value }) => value)).toEqual(['construction', 'operating']);
	expect(site?.name.map(({ value }) => value)).toEqual(['AMS6', 'Digital Realty AMS6']);
	expect(site?.operator).toMatchObject([
		{ value: 'Digital Realty', source: 'https://example.com/ams6' }
	]);
	expect(site?.capacityMw).toMatchObject([{ value: 12 }]);
	expect(site?.location.precision).toBe('building');
	expect(site?.checked).toBe('2026-12-27');
});

test('a cloud region never merges with a site', () => {
	const region = curated({ kind: 'region', precision: 'city' });
	const { sites, reviews } = dedupe([...pick('node/2745067310'), ...region]);
	expect([sites.length, reviews.length]).toEqual([2, 0]);
});

function directory(
	name: string,
	entries: Partial<DirectoryFile['entries'][number]>[]
): [string, DirectoryFile] {
	return [
		name,
		{
			source: 'https://example.com/list',
			accessed: '2026-12-27',
			entries: entries.map((entry, i) => ({
				key: `entry-${i}`,
				url: 'https://example.com/list/entry',
				name: 'AMS6',
				operator: 'Digital Realty',
				country: 'NL',
				position: pick('node/2745067310')[0]?.draft.location.position ?? [0, 0],
				...entry
			}))
		}
	];
}

test('two directories that list one site describe one site', () => {
	const [pdb, dcm] = [
		directory('peeringdb', [{ name: 'AMS6' }]),
		directory('datacentermap', [{ name: 'Digital Realty AMS6' }])
	];
	const { sites } = dedupe([...readDirectory(...pdb), ...readDirectory(...dcm)]);
	expect(sites).toHaveLength(1);
	expect(sites[0]?.refs).toEqual(['peeringdb:entry-0', 'datacentermap:entry-0']);
});

test('a directory site joins the mapped building it names', () => {
	const dcm = directory('datacentermap', [
		{ name: 'Digital Realty AMS6', position: pick('way/269242742')[0]?.draft.location.position }
	]);
	const { sites } = dedupe([...pick('way/269242742'), ...readDirectory(...dcm)]);
	expect(sites).toHaveLength(1);
	expect(sites[0]?.refs).toEqual(['osm:way/269242742', 'datacentermap:entry-0']);
});

test('a building listed twice under variant operator names is one site', () => {
	const [one] = readDirectory(
		...directory('peeringdb', [
			{
				name: 'Datacenter Weidach',
				operator: 'Vorarlberger Informatik- und Telekommunikationsdienstleistungsgesellschaft mbH',
				address: 'Weidachstrasse 10, Bregenz, Vorarlberg 6900',
				position: [9.73827, 47.488633]
			}
		])
	);
	const [two] = readDirectory(
		...directory('datacentermap', [
			{
				name: 'Datacenter Weidach',
				operator: 'VTG',
				address: 'Weidachstraße 10, Bregenz, 6900',
				position: [9.738252, 47.488631]
			}
		])
	);
	const sites = dedupe([one, two].filter(Boolean) as never[]).sites;
	expect(sites).toHaveLength(1);
	expect(sites[0]?.address.map(({ value }) => value)).toEqual([
		'Weidachstrasse 10, Bregenz, Vorarlberg 6900',
		'Weidachstraße 10, Bregenz, 6900'
	]);
});

test('two nearby buildings with different house numbers stay apart', () => {
	const [one] = readDirectory(
		...directory('peeringdb', [
			{
				name: 'DC North',
				operator: 'Operator One',
				address: '42A Bluett Drive, NSW 2567',
				position: [150.768119, -34.037143]
			}
		])
	);
	const [two] = readDirectory(
		...directory('datacentermap', [
			{
				name: 'DC North',
				operator: 'Operator Two',
				address: '42B Bluett Drive, NSW 2567',
				position: [150.768119, -34.037143]
			}
		])
	);
	expect(dedupe([one, two].filter(Boolean) as never[]).sites).toHaveLength(2);
});

test('a code with a two-letter prefix is the same code, and one digit more is not', () => {
	expect(sharesCode(['edcphx1'], ['phx1'])).toBe(true);
	expect(sharesCode(['phx1'], ['phx10'])).toBe(false);
	const a = readDirectory(...directory('peeringdb', [{ name: 'PHX01' }]))[0];
	const b = readDirectory(...directory('datacentermap', [{ name: 'EDCPHX01' }]))[0];
	const c = readDirectory(
		...directory('datacentermap', [{ name: 'SV10', operator: 'Digital Realty' }])
	)[0];
	expect(a && b && sameListing(a, b)).toBe(true);
	expect(a && c && sameListing(a, c)).toBe(false);
});

test('names that differ only in punctuation or case are one name', () => {
	const names = [
		{ value: 'NeutraDC Surabaya' },
		{ value: 'NeutraDC: Surabaya' },
		{ value: 'neutradc  surabaya' },
		{ value: 'NeutraDC Batam' }
	];
	expect(distinctNames(names).map(({ value }) => value)).toEqual([
		'NeutraDC Surabaya',
		'NeutraDC Batam'
	]);
});

const HERE = pick('node/2745067310')[0]?.draft.location.position ?? [0, 0];
/** A position this many meters north of the first one. */
const north = (meters: number): [number, number] => [HERE[0], HERE[1] + meters / 111_320];

test('an airport code of two operators does not make one site', () => {
	const pdb = directory('peeringdb', [
		{ name: 'DFW1', operator: 'Rackspace', position: HERE },
		{ name: 'DFW1', operator: 'Cologix', position: north(900) }
	]);
	const dcm = directory('datacentermap', [
		{ name: 'DFW1', operator: 'CyrusOne', position: north(1800) }
	]);
	expect(dedupe([...readDirectory(...pdb), ...readDirectory(...dcm)]).sites).toHaveLength(3);
});

test('numbered buildings of one campus stay apart, each with its own listing', () => {
	const buildings = [
		{ name: 'Equinix DC1', operator: 'Equinix', position: HERE },
		{ name: 'Equinix DC2', operator: 'Equinix', position: north(90) }
	];
	const { sites } = dedupe([
		...readDirectory(...directory('peeringdb', buildings)),
		...readDirectory(...directory('datacentermap', buildings))
	]);
	expect(sites.map((site) => site.refs)).toEqual([
		['peeringdb:entry-0', 'datacentermap:entry-0'],
		['peeringdb:entry-1', 'datacentermap:entry-1']
	]);
});

test('a curated site without a mapped building joins the listing with its code', () => {
	const own = curated({ position: north(700) });
	const pdb = directory('peeringdb', [{ name: 'Digital Realty AMS6' }, { name: 'AMS7' }]);
	const { sites } = dedupe([...own, ...readDirectory(...pdb)]);
	expect(sites).toHaveLength(2);
	expect(sites.some(({ refs }) => refs.length === 2 && refs.includes('peeringdb:entry-0'))).toBe(
		true
	);
});

test('an explicit link picks the right building even when both share the campus code', () => {
	const own = curated(
		{
			name: 'Aruba IT3 DC-C',
			precision: 'city',
			country: 'IT',
			position: [9.5881, 45.6978],
			capacityMw: 3,
			same: ['datacentermap:16979']
		},
		'Aruba'
	);
	const listings = directory('datacentermap', [
		{
			key: '16977',
			name: 'Aruba.it IT3 DC-A',
			country: 'IT',
			operator: 'Aruba',
			position: [9.588697, 45.706868]
		},
		{
			key: '16979',
			name: 'Aruba.it IT3 DC-C',
			country: 'IT',
			operator: 'Aruba',
			position: [9.590141, 45.706417]
		}
	]);
	const { sites } = dedupe([...own, ...readDirectory(...listings)]);
	expect(sites).toHaveLength(2);
	expect(
		sites.find((site) => site.refs.includes('datacentermap:16979'))?.capacityMw[0]?.value
	).toBe(3);
});

test('listings a curated entry links become one site, others stay apart', () => {
	const listings = [
		...readDirectory(...directory('peeringdb', [{ name: 'NSSC-Abuja' }, { name: 'AMS7' }])),
		...readDirectory(...directory('datacentermap', [{ name: 'National Shared Services Center' }]))
	];
	expect(dedupe(listings).sites).toHaveLength(3);
	const own = curated({
		name: 'National Shared Services Centre',
		same: ['peeringdb:entry-0', 'datacentermap:entry-0', 'baxtel:gone']
	});
	const { sites } = dedupe([...own, ...listings]);
	expect(sites.map((site) => site.refs.length).sort()).toEqual([1, 3]);
});

test('a campus listing does not join two mapped buildings', () => {
	const building = (id: number, name: string, meters: number) => {
		const [found] = pick('node/2745067310');
		if (!found) throw new Error('fixture is gone');
		const [lon, lat] = north(meters);
		const corners = [
			[0, 0],
			[1, 0],
			[1, 1],
			[0, 1],
			[0, 0]
		] as const;
		const ring = corners.map(([x, y]): LonLat => [lon + x / 5000, lat + y / 5000]);
		const location = { ...found.draft.location, position: [lon, lat] as LonLat };
		const named = [{ value: name, source: 'https://osm.org', accessed: '2026-12-27' }];
		const draft = { ...found.draft, refs: [`osm:way/${id}`], name: named, location };
		return { ...found, labels: [name], shape: createShape([ring]), isBuilding: true, draft };
	};
	const mapped = [building(1, 'AMS2-A', 0), building(2, 'AMS2-B', 80)];
	const pdb = directory('peeringdb', [{ name: 'AMS2 A', position: north(0) }]);
	const info = directory('datacentreinfo', [{ name: 'AMS2', position: north(40) }]);
	const { sites } = dedupe([...mapped, ...readDirectory(...pdb), ...readDirectory(...info)]);
	const withBoth = sites.filter(
		({ refs }) => refs.includes('osm:way/1') && refs.includes('osm:way/2')
	);
	expect(withBoth).toEqual([]);
});
