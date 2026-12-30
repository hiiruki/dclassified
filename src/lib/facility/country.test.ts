import { expect, test } from 'vitest';
import { type CountrySite, countryList, summarizeCountry } from './country.ts';

const site = (overrides: Partial<CountrySite>): CountrySite => ({
	id: 1,
	name: null,
	operator: null,
	city: null,
	precision: 'city',
	capacityMw: null,
	pue: null,
	yearBuilt: null,
	...overrides
});

test('country summary counts sites, operators, cities and coverage', () => {
	const summary = summarizeCountry('US', [
		site({
			operator: 'Equinix',
			city: 'Ashburn',
			precision: 'building',
			capacityMw: 10,
			pue: 1.2,
			yearBuilt: 2010
		}),
		site({
			operator: 'Equinix',
			city: 'Ashburn',
			precision: 'address',
			capacityMw: 5,
			pue: null,
			yearBuilt: 2012
		}),
		site({
			operator: 'Digital Realty',
			city: 'Dallas',
			precision: 'city',
			capacityMw: null,
			pue: 1.5,
			yearBuilt: null
		}),
		site({ precision: 'country' })
	]);

	expect(summary).toMatchObject({
		code: 'US',
		slug: 'us',
		name: 'United States',
		total: 4,
		operators: 2,
		unnamedOperators: 1,
		unnamedCities: 1,
		capacity: 2,
		pue: 2,
		yearBuilt: 2
	});
	expect(summary.precision).toEqual({ building: 1, address: 1, city: 1, country: 1 });
	expect(summary.topOperators).toEqual([
		['Equinix', 2],
		['Digital Realty', 1]
	]);
	expect(summary.topCities).toEqual([
		['Ashburn', 2],
		['Dallas', 1]
	]);
});

test('countries are listed by sites, then by name', () => {
	const list = countryList(
		new Map([
			['US', summarizeCountry('US', [site({}), site({})])],
			['DE', summarizeCountry('DE', [site({})])],
			['FR', summarizeCountry('FR', [site({})])]
		])
	);
	expect(list.map(({ code }) => code)).toEqual(['US', 'FR', 'DE']);
});

test('country summary puts equal counts in name order', () => {
	const summary = summarizeCountry('DE', [
		site({ operator: 'Zeta', city: 'Munich' }),
		site({ operator: 'Alpha', city: 'Berlin' })
	]);
	expect(summary.topOperators.map(([name]) => name)).toEqual(['Alpha', 'Zeta']);
	expect(summary.topCities.map(([name]) => name)).toEqual(['Berlin', 'Munich']);
});
