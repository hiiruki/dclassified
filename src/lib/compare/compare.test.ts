import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { comparePairs, parseCompareTokens, resolveCompareSites } from './compare.ts';

const site = (id: number, position: [number, number]): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'building',
	position
});

test('compare tokens keep order, remove duplicates and cap at four', () => {
	expect(parseCompareTokens('a, b,a, c,d,e')).toEqual(['a', 'b', 'c', 'd']);
	expect(parseCompareTokens(null)).toEqual([]);
	expect(parseCompareTokens('')).toEqual([]);
});

test('compare resolves numeric ids and slugs in query order', () => {
	const sites = [site(1, [0, 0]), site(2, [1, 0]), site(3, [2, 0])];
	const slugs = { alpha: 2, beta: 3 };
	expect(resolveCompareSites(sites, ['beta', '1', 'missing'], slugs).map(({ id }) => id)).toEqual([
		3, 1
	]);
	expect(resolveCompareSites(sites, ['2', '2', '999']).map(({ id }) => id)).toEqual([2]);
});

test('compare pairs include straight-line distance between every pair', () => {
	const pairs = comparePairs([site(1, [0, 0]), site(2, [0, 1]), site(3, [1, 1])]);
	expect(pairs).toHaveLength(3);
	expect(pairs[0]?.meters).toBeGreaterThan(110_000);
});
