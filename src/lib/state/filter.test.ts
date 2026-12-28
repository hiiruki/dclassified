import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import {
	applyFilter,
	choices,
	describeFilter,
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
	const params = new URLSearchParams('operator=a&country=DE&status=planned&precision=city');
	writeFilter(params, NO_FILTER);
	expect(formatHash(params)).toBe('');
});

test('a filter reads as a sentence', () => {
	expect(describeFilter(NO_FILTER)).toBe('None');
	expect(
		describeFilter({
			operator: 'Equinix',
			country: 'SG',
			status: ['construction', 'planned'],
			precision: ['city']
		})
	).toBe('Equinix, Singapore, Under construction or Planned, City precision');
});
