import { expect, test } from 'vitest';
import type { Facility } from '../src/lib/data/schema.ts';
import { detectChanges } from './changes.ts';

const source = { source: 'https://example.com/listing', accessed: '2026-12-29' };
const facility = (id: number, rest: Partial<Facility> = {}): Facility => ({
	id,
	slug: `s-${id}`,
	kind: 'site',
	name: [{ value: `Site ${id}`, ...source }],
	operator: [{ value: 'Equinix', ...source }],
	operatorQid: null,
	address: [],
	city: [],
	country: 'NO',
	status: [{ value: 'operating', ...source }],
	capacityMw: [],
	website: [],
	location: { position: [10.75, 59.91], precision: 'address', ...source },
	footprint: null,
	refs: [`osm:node/${id}`],
	checked: '2026-12-29',
	removed: null,
	...rest
});
const ids = [
	{ id: 1, slug: 's-1', refs: ['osm:node/1'], removed: null, mergedInto: null },
	{ id: 2, slug: 's-2', refs: ['osm:node/2'], removed: null, mergedInto: null }
];

test('reports added, changed and removed sites from the previous run', () => {
	const before = new Map([
		[1, facility(1)],
		[2, facility(2, { capacityMw: [{ value: 5, ...source }] })]
	]);
	const after = [facility(1, { capacityMw: [{ value: 10, ...source }] }), facility(3)];
	const changes = detectChanges(before, after, '2027-01-01', [
		...ids,
		{ id: 3, slug: 's-3', refs: ['osm:node/3'], removed: null, mergedInto: null }
	]);
	expect(changes).toEqual([
		{
			date: '2027-01-01',
			kind: 'changed',
			id: 1,
			slug: 's-1',
			name: 'Site 1',
			fields: ['capacityMw']
		},
		{ date: '2027-01-01', kind: 'added', id: 3, slug: 's-3', name: 'Site 3' },
		{ date: '2027-01-01', kind: 'removed', id: 2, slug: 's-2', name: 'Site 2' }
	]);
});
