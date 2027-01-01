import { expect, test } from 'vitest';
import fixture from './fixtures/osm.json' with { type: 'json' };
import { contains } from './geo.ts';
import {
	cleanText,
	cleanUrl,
	isLocationVague,
	normalize,
	type OsmElement,
	statusOf
} from './normalize.ts';

const elements = fixture as unknown as OsmElement[];
const DAY = '2026-12-27';
const { records, skipped } = normalize(elements, DAY, () => 'NL');

const find = (ref: string) => {
	const record = records.find(({ draft }) => draft.refs[0] === ref);
	if (!record) throw new Error(`${ref} is not in the fixture`);
	return record;
};
const one = (tags: OsmElement['tags']) => {
	const node: OsmElement = { type: 'node', id: 1, lat: 52, lon: 5, tags };
	return normalize([node], DAY, () => 'NL').records[0]?.draft;
};

test('text loses control and direction characters, keeps its letters', () => {
	expect(cleanText('  Data\u0000\n center\u202e  \u2066AM3\u2069 ')).toBe('Data center AM3');
	expect(cleanText(' \u200b\t')).toBeNull();
	expect(cleanText('می‌نویسد')).toBe('می‌نویسد');
});

test.each([
	['javascript:alert(1)', null],
	[' java\nscript:alert(1)', null],
	['data:text/html,x', null],
	['www,microsoft.com/es-pr', null],
	['https://bank.example@evil.example/', null],
	['http://www.datasitecolo.com', null],
	['https://site.test/a b', 'https://site.test/a%20b'],
	['HTTP://Site.test', 'http://site.test/']
])('url %j', (raw, expected) => {
	expect(cleanUrl(raw)).toBe(expected);
});

test('a rejected website is an empty claim, not a broken one', () => {
	expect(one({ telecom: 'data_center', website: 'javascript:alert(1)' })?.website).toEqual([]);
});

test('an element mapped as another place is not a data center', () => {
	const reason = (tags: OsmElement['tags']) =>
		normalize([{ type: 'node', id: 1, lat: 52, lon: 5, tags }], DAY, () => 'NL').skipped[0]?.reason;
	expect(reason({ telecom: 'data_center', shop: 'computer' })).toBe('mapped as a shop (computer)');
	expect(reason({ telecom: 'data_center', amenity: 'internet_cafe' })).toBe(
		'mapped as internet cafe'
	);
	expect(reason({ telecom: 'data_center', man_made: 'mast' })).toBe('mapped as a mast');
	expect(reason({ telecom: 'data_center', building: 'school' })).toBe('mapped as a school');
	expect(reason({ telecom: 'data_center', building: 'yes' })).toBeUndefined();
	expect(
		normalize(
			[
				{
					type: 'node',
					id: 9782477368,
					lat: 25,
					lon: 88,
					tags: { telecom: 'data_center', name: 'Central Computer Lab' }
				}
			],
			DAY,
			() => 'IN'
		).skipped[0]?.reason
	).toContain('reviewed as not a data center');
});

test('a bare point is marked for the build to keep only when confirmed', () => {
	const { records, skipped } = normalize(
		[{ type: 'node', id: 1, lat: 52, lon: 5, tags: { telecom: 'data_center', name: 'Vault' } }],
		DAY,
		() => 'NL'
	);
	expect(skipped).toEqual([]);
	expect(records[0]?.bare).toBe(true);
	expect(
		normalize(
			[
				{
					type: 'node',
					id: 2,
					lat: 52,
					lon: 5,
					tags: { telecom: 'data_center', name: 'Vault', website: 'https://example.org/' }
				}
			],
			DAY,
			() => 'NL'
		).records[0]?.bare
	).toBeUndefined();
});

test.each<[OsmElement['tags'], string | null]>([
	[{ telecom: 'data_center' }, 'operating'],
	[{ 'construction:telecom': 'data_center' }, 'construction'],
	[{ telecom: 'data_center', building: 'construction' }, 'construction'],
	[{ telecom: 'data_center', building: 'yes', construction: 'data_center' }, 'construction'],
	[{ industrial: 'data_centre', landuse: 'construction' }, 'construction'],
	[{ telecom: 'data_center', construction: 'no' }, 'operating'],
	[{ 'proposed:telecom': 'data_center' }, 'planned'],
	[{ telecom: 'data_center', construction: 'yes', proposed: '2028-2029' }, 'planned'],
	[{ telecom: 'data_center', 'was:shop': 'supermarket' }, 'operating'],
	[{ telecom: 'data_center', abandoned: 'yes' }, null],
	[{ telecom: 'data_center', end_date: '2021-04' }, null],
	[{ telecom: 'data_center', end_date: '2031' }, 'operating'],
	[{ telecom: 'data_center', building: 'yes', start_date: '2027' }, 'construction'],
	[{ telecom: 'data_center', start_date: '2027-03' }, 'planned'],
	[{ telecom: 'data_center', opening_date: '2026-12-28' }, 'planned'],
	[{ telecom: 'data_center', opening_date: '2026-12-27' }, 'operating'],
	[{ telecom: 'data_center', start_date: '2026' }, 'operating'],
	[{ telecom: 'data_center', name: 'Proposed Data Center' }, 'operating']
])('status of %j', (tags, status) => {
	expect(statusOf(tags, DAY)).toBe(status);
});

test('an element out of use is reported, not published', () => {
	expect(skipped).toEqual([{ ref: 'osm:way/278667867', reason: 'mapped as no longer in use' }]);
});

test('only an outline tagged as a building is a building', () => {
	const building = find('osm:way/68167898').draft;
	expect(building.location.precision).toBe('building');
	expect(building.footprint?.[0]?.length).toBeGreaterThanOrEqual(4);

	for (const ref of ['osm:node/2745067310', 'osm:way/1333289545', 'osm:relation/22282960']) {
		const { location, footprint } = find(ref).draft;
		expect([location.precision, footprint]).toEqual(['address', null]);
	}
	const node = one({ telecom: 'data_center', building: 'yes' });
	expect(node?.location.precision).toBe('address');
});

test.each([
	[{ note: 'location is approximate' }, true],
	[{ note: 'location and boundary very approximate' }, true],
	[{ note: 'Approximate position, waiting for new satellite imagery' }, true],
	[{ name: 'Teton Digital Northern Forge Campus (Approximate Location)' }, true],
	[{ fixme: 'determine exact location/building' }, true],
	[{ fixme: 'ubicación real' }, true],
	[{ fixme: 'Exact location inside building unknown; verify suite or floor' }, false],
	[{ fixme: 'Shape is approximate—redo once UrbIS-Vector is updated' }, false],
	[{ note: 'boundary very approximate' }, false],
	[{ note: 'height is estimate based on AHN3' }, false],
	[{ description: 'Colocation at an exact location' }, false]
])('location is a guess in %j: %s', (tags, expected) => {
	expect(isLocationVague(tags)).toBe(expected);
});

test('a building at a guessed location is not shown as that building', () => {
	const moved = elements.map((element) =>
		element.id === 68167898
			? { ...element, tags: { ...element.tags, note: 'location is approximate' } }
			: element
	);
	const { draft } =
		normalize(moved, DAY, () => 'NL').records.find(({ draft }) =>
			draft.refs.includes('osm:way/68167898')
		) ?? {};
	expect([draft?.location.precision, draft?.footprint]).toEqual(['city', null]);
});

test('the position is inside the outline, also when the building bends around its center', () => {
	for (const { shape, draft } of records) {
		if (shape) expect(contains(shape, draft.location.position), draft.refs[0]).toBe(true);
	}
});

test('a Latin name is displayed first and the local one is kept', () => {
	expect(find('osm:relation/22282960').draft.name.map(({ value }) => value)).toEqual([
		'National Supercomputing Center of Tianjin',
		'国家超级计算天津中心'
	]);
});

test('unknown stays empty, also for power tags nobody defined', () => {
	expect(one({ telecom: 'data_center', it_power: '96 MW' })).toMatchObject({
		name: [],
		operator: [],
		operatorQid: null,
		address: [],
		city: [],
		capacityMw: [],
		website: []
	});
});

test('an item that belongs to another operator is not used', () => {
	const node = (id: number, qid: string): OsmElement => ({
		type: 'node',
		id,
		lat: 0,
		lon: 0,
		tags: { operator: 'Amazon Web Services', 'operator:wikidata': qid }
	});
	const { records } = normalize(
		[node(1, 'Q95'), node(2, 'Q456157'), node(3, 'Q456157')],
		DAY,
		() => 'US'
	);
	expect(records.map(({ draft }) => draft.operatorQid)).toEqual([null, 'Q456157', 'Q456157']);
});

test('a point without a country stops the run and is named', () => {
	expect(() => normalize(elements, DAY, () => null)).toThrow('osm:way/269242742');
});
