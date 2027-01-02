import { expect, test } from 'vitest';
import type { Facility } from '../src/lib/data/schema.ts';
import { datasetDate, detectChanges, recordChanges } from './changes.ts';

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

test('reports a site marked removed in the current records', () => {
	const before = new Map([[1, facility(1)]]);
	const after = [facility(1, { removed: '2027-01-01' })];
	expect(detectChanges(before, after, '2027-01-01', ids)).toEqual([
		{
			date: '2027-01-01',
			kind: 'removed',
			id: 1,
			slug: 's-1',
			name: 'Site 1'
		}
	]);
});

test('uses today after a new difference and the newest recorded date otherwise', () => {
	const baseline = { date: '2026-12-27', kind: 'baseline' as const, count: 26004 };
	const entries = [baseline, { date: '2027-01-02', kind: 'changed' as const, id: 1 }];
	expect(datasetDate(true, '2027-01-03', entries, '2026-12-27')).toBe('2027-01-03');
	expect(datasetDate(false, '2027-01-03', entries, '2026-12-27')).toBe('2027-01-02');
	expect(datasetDate(false, '2027-01-03', [baseline], '2026-12-27')).toBe('2026-12-27');
	expect(datasetDate(false, '2027-01-03', [baseline])).toBe('2027-01-03');
});

test('keeps earlier history when a run has many changes', () => {
	const baseline = { date: '2026-12-27', kind: 'baseline' as const, count: 26004 };
	const stored = [
		baseline,
		...Array.from({ length: 5001 }, (_, i) => ({
			date: '2026-12-27',
			kind: 'changed' as const,
			id: i + 10,
			fields: ['website']
		}))
	];
	const detected = [{ date: '2027-01-02', kind: 'added' as const, id: 99999 }];
	const changes = recordChanges(stored, detected, baseline);
	expect(changes).toHaveLength(5003);
	expect(changes[0]).toEqual(baseline);
	expect(changes[5001]).toEqual(stored[5001]);
	expect(changes.at(-1)).toEqual(detected[0]);
});
