import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import {
	applyFilter,
	choices,
	describeFilter,
	FILTER_PRESETS,
	type Filter,
	NO_FILTER,
	readFilter,
	writeFilter
} from './filter.ts';
import { formatHash } from './hash.ts';

const site = (id: number, rest: Partial<Site>): Site => ({
	...{ id, name: null, operator: null, city: null, country: 'DE' },
	...{ status: 'operating', precision: 'building', position: [0, 0] },
	...rest
});
const sites = [
	site(1, { operator: 'AT&T', country: 'US' }),
	site(2, { operator: 'AT&T', status: 'planned' }),
	site(3, { operator: 'Equinix', status: 'construction', precision: 'city' }),
	site(4, {})
];
const ids = (filter: Partial<Filter>) =>
	applyFilter(sites, { ...NO_FILTER, ...filter }).map(({ id }) => id);
const idsFrom = (some: Site[], filter: Partial<Filter>) =>
	applyFilter(some, { ...NO_FILTER, ...filter }).map(({ id }) => id);

test('parts narrow each other, values of one part widen it', () => {
	expect(ids({})).toEqual([1, 2, 3, 4]);
	expect(ids({ operator: 'AT&T', country: 'DE' })).toEqual([2]);
	expect(ids({ status: ['construction', 'planned'] })).toEqual([2, 3]);
	expect(ids({ operator: 'Equinix', precision: ['building'] })).toEqual([]);
});

test('a choice counts what it would lead to, not what is shown now', () => {
	const counts = choices(sites, { ...NO_FILTER, operator: 'AT&T', status: ['planned'] });
	expect([...counts.status]).toEqual([
		['operating', 1],
		['planned', 1]
	]);
	expect([...counts.operator]).toEqual([['AT&T', 1]]);
	expect([...counts.country]).toEqual([['DE', 1]]);
});

// Bug: the address used to be decoded as a whole, which cut "AT&T" in two.
test.each(['AT&T', 'Deutsche Telekom', 'A1 / Telekom Austria', '50% + #1, Ltd.', 'さくら', 'a=b'])(
	'%s survives the address',
	(operator) => {
		const filter: Filter = {
			...NO_FILTER,
			operator,
			country: 'JP',
			status: ['construction', 'planned'],
			precision: ['city']
		};
		const params = new URLSearchParams('map=3/1/2');
		writeFilter(params, filter);
		const hash = formatHash(params);
		expect(hash).toContain('map=3/1/2');
		expect(hash).toContain('status=construction,planned');
		expect(readFilter(new URLSearchParams(hash.slice(1)))).toEqual(filter);
	}
);

test('a name that ends in a dot survives a chat program', () => {
	const params = new URLSearchParams({ operator: 'Equinix, Inc.' });
	expect(formatHash(params)).toBe('#operator=Equinix,+Inc%2E');
});

test('an address with nonsense keeps what makes sense', () => {
	const params = new URLSearchParams('operator=&country=de&status=planned,x,planned&precision=9');
	expect(readFilter(params)).toEqual({ ...NO_FILTER, country: 'DE', status: ['planned'] });
});

test('no filter leaves no trace in the address', () => {
	const params = new URLSearchParams(
		'operator=a&country=DE&status=planned&precision=city&known=pue&missing=year'
	);
	writeFilter(params, NO_FILTER);
	expect(formatHash(params)).toBe('');
});

test('a filter reads as a sentence', () => {
	expect(describeFilter(NO_FILTER)).toBe('None');
	expect(
		describeFilter({
			...NO_FILTER,
			operator: 'Equinix',
			country: 'SG',
			status: ['construction', 'planned'],
			precision: ['city']
		})
	).toBe('Equinix, Singapore, Under construction or Planned, City precision');
});

test('capacity, PUE, year, tier and security narrow and survive the address', () => {
	const facts = [
		site(1, { capacityMw: 12, pue: 1.3, yearBuilt: 2020, tier: 'Tier III', securityCount: 2 }),
		site(2, { capacityMw: 2, pue: 1.5, yearBuilt: 2010, tier: 'Tier IV', securityCount: null }),
		site(3, {})
	];
	expect(applyFilter(facts, { ...NO_FILTER, minCapacity: 5 }).map(({ id }) => id)).toEqual([1]);
	expect(applyFilter(facts, { ...NO_FILTER, maxPue: 1.4 }).map(({ id }) => id)).toEqual([1]);
	expect(applyFilter(facts, { ...NO_FILTER, built: 2010 }).map(({ id }) => id)).toEqual([2]);
	expect(applyFilter(facts, { ...NO_FILTER, built: 2020 }).map(({ id }) => id)).toEqual([1, 2]);
	expect(applyFilter(facts, { ...NO_FILTER, built: 2000 }).map(({ id }) => id)).toEqual([]);
	expect(applyFilter(facts, { ...NO_FILTER, tier: 'Tier IV' }).map(({ id }) => id)).toEqual([2]);
	expect(applyFilter(facts, { ...NO_FILTER, security: true }).map(({ id }) => id)).toEqual([1]);

	const filter: Filter = {
		...NO_FILTER,
		minCapacity: 5,
		maxPue: 1.4,
		built: 2020,
		tier: 'Tier III',
		security: true
	};
	const params = new URLSearchParams();
	writeFilter(params, filter);
	expect(readFilter(params)).toEqual(filter);
	expect(describeFilter(filter)).toBe('5+ MW, PUE ≤ 1.4, Built by 2020, Tier III, Has security');
	expect(params.get('capacity')).toBe('5');
	expect(params.get('pue')).toBe('1.4');
	expect(params.get('built')).toBe('2020');
	expect(params.get('security')).toBe('1');
});

test('published and missing facts narrow and survive the address', () => {
	const facts = [
		site(1, { capacityMw: 12, pue: 1.3, yearBuilt: 2020 }),
		site(2, { capacityMw: 2, pue: null, yearBuilt: null }),
		site(3, {})
	];
	expect(applyFilter(facts, { ...NO_FILTER, known: ['capacity'] }).map(({ id }) => id)).toEqual([
		1, 2
	]);
	expect(applyFilter(facts, { ...NO_FILTER, known: ['pue'] }).map(({ id }) => id)).toEqual([1]);
	expect(applyFilter(facts, { ...NO_FILTER, missing: ['pue'] }).map(({ id }) => id)).toEqual([
		2, 3
	]);
	expect(applyFilter(facts, { ...NO_FILTER, missing: ['year'] }).map(({ id }) => id)).toEqual([
		2, 3
	]);
	const filter: Filter = { ...NO_FILTER, known: ['capacity'], missing: ['pue', 'year'] };
	const params = new URLSearchParams();
	writeFilter(params, filter);
	expect(readFilter(params)).toEqual(filter);
	expect(params.get('known')).toBe('capacity');
	expect(params.get('missing')).toBe('pue,year');
	expect(describeFilter(filter)).toBe('Capacity published, PUE, Year built missing');

	expect(FILTER_PRESETS.map(({ label }) => label)).toEqual([
		'Exact buildings',
		'Operating with capacity',
		'Under construction',
		'PUE unknown',
		'Year unknown',
		'Tier recorded',
		'Security recorded'
	]);
	expect(applyFilter(facts, FILTER_PRESETS[0].filter)).toHaveLength(3);
	expect(applyFilter(facts, FILTER_PRESETS[1].filter).map(({ id }) => id)).toEqual([1, 2]);
	expect(applyFilter(facts, FILTER_PRESETS[3].filter).map(({ id }) => id)).toEqual([2, 3]);
});

test('tier and security count as published and missing facts', () => {
	const facts = [
		site(1, { capacityMw: 12, tier: 'Tier III', securityCount: 2 }),
		site(2, { capacityMw: 2, tier: null, securityCount: null }),
		site(3, {})
	];
	expect(idsFrom(facts, { known: ['tier'] })).toEqual([1]);
	expect(idsFrom(facts, { missing: ['tier'] })).toEqual([2, 3]);
	expect(idsFrom(facts, { known: ['security'] })).toEqual([1]);
	expect(idsFrom(facts, { missing: ['security'] })).toEqual([2, 3]);
});

test('a city narrows and survives the address', () => {
	const facts = [
		site(1, { city: 'Ashburn', country: 'US' }),
		site(2, { city: 'Frankfurt', country: 'DE' }),
		site(3, { city: 'Ashburn', country: 'CA' })
	];
	expect(idsFrom(facts, { country: 'US', city: 'Ashburn' })).toEqual([1]);
	const filter: Filter = { ...NO_FILTER, country: 'US', city: 'Ashburn' };
	const params = new URLSearchParams();
	writeFilter(params, filter);
	expect(params.get('city')).toBe('Ashburn');
	expect(readFilter(params)).toEqual(filter);
	expect(describeFilter(filter)).toBe('United States, Ashburn');
});

test('a straight-line radius filters sites and survives the address', () => {
	const nearSites = [
		site(1, { position: [13.405, 52.52] }),
		site(2, { position: [13.5, 52.55] }),
		site(3, { position: [2.35, 48.86] })
	];
	const near = { lat: 52.52, lon: 13.405, km: 10 };
	expect(applyFilter(nearSites, { ...NO_FILTER, near }).map(({ id }) => id)).toEqual([1, 2]);
	const filter: Filter = { ...NO_FILTER, near };
	const params = new URLSearchParams();
	writeFilter(params, filter);
	expect(params.get('near')).toBe('52.52,13.405,10');
	expect(readFilter(params)).toEqual(filter);
	expect(describeFilter(filter)).toBe('Within 10 km straight-line of 52.52, 13.405');
	for (const raw of ['1,2', '91,0,10', '0,181,10', '0,0,0', '0,0,20001', 'a,b,c']) {
		expect(readFilter(new URLSearchParams(`near=${raw}`)).near).toBeNull();
	}
});

test('year counts are cumulative up to each year', () => {
	const facts = [
		site(1, { yearBuilt: 2010 }),
		site(2, { yearBuilt: 2010 }),
		site(3, { yearBuilt: 2020 }),
		site(4, {})
	];
	const counts = choices(facts, NO_FILTER);
	expect([...counts.built]).toEqual([
		[2010, 2],
		[2011, 2],
		[2012, 2],
		[2013, 2],
		[2014, 2],
		[2015, 2],
		[2016, 2],
		[2017, 2],
		[2018, 2],
		[2019, 2],
		[2020, 3]
	]);
});
