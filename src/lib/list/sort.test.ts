import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { sortSites } from './sort.ts';

const site = (id: number, facts: Partial<Site>): Site => ({
	id,
	name: null,
	operator: null,
	city: null,
	country: 'SG',
	status: 'operating',
	precision: 'building',
	position: [0, 0],
	...facts
});
const order = (
	sites: Site[],
	...[column, descending = false]: [Parameters<typeof sortSites>[1]['column'], boolean?]
) => sortSites(sites, { column, descending }).map(({ id }) => id);

test('sorts numbers in names by value, and ignores case and accents before them', () => {
	const sites = [
		site(1, { name: 'SG10' }),
		site(2, { name: 'SG2' }),
		site(3, { name: 'Équinix' }),
		site(4, { name: 'equinix 2' })
	];
	expect(order(sites, 'name')).toEqual([3, 4, 2, 1]);
	expect(order(sites, 'name', true)).toEqual([1, 2, 4, 3]);
});

test('keeps missing values last in both directions', () => {
	const sites = [site(1, {}), site(2, { city: 'Oslo' }), site(3, {}), site(4, { city: 'Bergen' })];
	expect(order(sites, 'city')).toEqual([4, 2, 1, 3]);
	expect(order(sites, 'city', true)).toEqual([2, 4, 1, 3]);
});

test('sorts a site without a name by the operator that stands in for it', () => {
	const sites = [site(1, {}), site(2, { name: 'Zeta' }), site(3, { operator: 'Equinix' })];
	expect(order(sites, 'name')).toEqual([3, 2, 1]);
});

test('sorts by the name of a country, not by its code', () => {
	const sites = [
		site(1, { country: 'CH' }),
		site(2, { country: 'SE' }),
		site(3, { country: 'DE' })
	];
	expect(order(sites, 'country')).toEqual([3, 2, 1]);
});

test('sorts status and precision by rank and keeps the order of equal sites', () => {
	const sites = [
		site(1, { status: 'planned', precision: 'country' }),
		site(2, { status: 'operating', precision: 'city' }),
		site(3, { status: 'construction', precision: 'address' }),
		site(4, { status: 'operating', precision: 'building' })
	];
	expect(order(sites, 'status')).toEqual([2, 4, 3, 1]);
	expect(order(sites, 'status', true)).toEqual([1, 3, 2, 4]);
	expect(order(sites, 'precision')).toEqual([4, 3, 2, 1]);
});
