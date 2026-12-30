import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SearchResult } from './search.ts';
import { createIndex, fold } from './search-index.ts';
import { decodeSites, type Site, siteTitle } from './sites.ts';

const read = (file: string) => JSON.parse(readFileSync(`static/data/${file}`, 'utf8'));
const sites = decodeSites(read('index.json'));
const siteOf = new Map(sites.map((site) => [site.id, site]));
const index = createIndex(sites, read('search.json'));

const nameOf = (result: SearchResult | undefined) => {
	if (result?.kind !== 'site') return result;
	const site = siteOf.get(result.id);
	return site && siteTitle(site);
};
const first = (query: string) => index.find(query, 40)[0];
/** The data changes every week, so what one site is called is tested on sites that do not. */
const fixed: Site = {
	id: 1,
	name: null,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'building',
	position: [13.2, 52.5]
};
const operator = (name: string) => ({
	kind: 'operator',
	name,
	count: sites.filter((site) => site.operator === name).length
});
const country = (code: string) => ({
	kind: 'country',
	code,
	count: sites.filter((site) => site.country === code).length
});
const city = (name: string, code: string) => ({
	kind: 'city',
	name,
	country: code,
	count: sites.filter((site) => site.city === name && site.country === code).length
});

describe('find', () => {
	it('puts an operator, country or city typed in full before the sites', () => {
		expect(first('equinix')).toEqual(operator('Equinix'));
		expect(first('GERMANY')).toEqual(country('DE'));
		expect(first('de')).toEqual(country('DE'));
		expect(first('uk')).toEqual(country('GB'));
		expect(first('new york')).toEqual(city('New York', 'US'));
		expect(index.find('singapore', 2)).toEqual([country('SG'), city('Singapore', 'SG')]);
		expect(first('paris france')).toEqual(city('Paris', 'FR'));
	});

	it('forgives typos', () => {
		expect(first('equinx')).toEqual(operator('Equinix'));
		expect(first('eqiunix')).toEqual(operator('Equinix'));
		expect(first('germny')).toEqual(country('DE'));
		expect(first('santa clra')).toEqual(city('Santa Clara', 'US'));
		// One site has it as its operator. The one meant has hundreds.
		expect(index.find('digital reality', 40)).toContainEqual(operator('Digital Realty'));
	});

	it('ignores case and accents', () => {
		expect(index.find('zurich', 2)).toContainEqual(city('Zürich', 'CH'));
		expect(first('ZÜRICH')).toEqual(first('zurich'));
		expect(first('reykjanesbaer')).toEqual(city('Reykjanesbær', 'IS'));
		expect(first('lodz')).toEqual(city('Łódź', 'PL'));
	});

	it('knows an operator by its initials', () => {
		expect(first('aws')).toEqual(operator('Amazon Web Services'));
	});

	it('finds the site of a code and nothing that only looks like it', () => {
		const names = ['Equinix SG3', 'Equinix SG1', 'Digital Realty IAD39', 'Digital Realty IAD3'];
		const codes = createIndex(
			names.map((name, id) => ({ ...fixed, id, name })),
			[]
		);
		expect(codes.find('SG3', 40)).toEqual([{ kind: 'site', id: 0 }]);
		expect(codes.find('iad39', 40)).toEqual([{ kind: 'site', id: 2 }]);
		expect(codes.find('iad-39', 40)).toEqual(codes.find('iad39', 40));
		const region = index.find('ap-southeast-3', 40).map(nameOf);
		expect(region.length).toBeGreaterThan(0);
		for (const name of region) expect(name).toContain('ap-southeast-3');
	});

	it('puts a site first for every code in a name', () => {
		const wrong = new Set<string>();
		for (const { name } of sites) {
			for (const code of fold(name ?? '').split(' ')) {
				if (!/^[a-z]{2,4}\d{1,3}$/.test(code) || wrong.has(code)) continue;
				// A city can be named `No. 9`, and an operator `data4`; the site itself still comes.
				const result = index.find(code, 40).find((found) => found.kind === 'site');
				const found = nameOf(result);
				if (typeof found !== 'string' || !fold(found).split(' ').includes(code)) wrong.add(code);
			}
		}
		expect([...wrong]).toEqual([]);
	});

	it('offers a coordinate pair as a point', () => {
		expect(index.find('52.52, 13.405', 40)[0]).toEqual({
			kind: 'coordinates',
			lat: 52.52,
			lon: 13.405
		});
		expect(index.find('52.52N, 13.405E', 40)[0]).toEqual({
			kind: 'coordinates',
			lat: 52.52,
			lon: 13.405
		});
		expect(index.find('95, 13.4', 40)).toEqual([]);
		expect(index.sites('52.52, 13.405')).toEqual([]);
	});

	it('finds text written without spaces', () => {
		const chinese = createIndex([{ ...fixed, name: '武威电信综合大楼' }], []);
		expect(chinese.find('电信', 40)).toEqual([{ kind: 'site', id: 1 }]);
	});

	it('tells the address of a site without a name', () => {
		const address = 'Nonnendammallee 15, 13599 Berlin';
		// Its source also names another operator, which is no address.
		const nameless = createIndex([fixed], [[1, address, 'Vattenfall']]);
		expect(nameless.find('Nonnendammallee 15', 40)).toEqual([{ kind: 'site', id: 1, address }]);
		for (const result of index.find('equinix', 40)) {
			if (result.kind === 'site' && siteOf.get(result.id)?.name) {
				expect(result).not.toHaveProperty('address');
			}
		}
	});

	it('keeps to the limit, and says nothing where nothing matches', () => {
		expect(index.find('data', 12)).toHaveLength(12);
		expect(index.find('xyzzyq', 40)).toEqual([]);
		expect(index.find('???', 40)).toEqual([]);
	});

	it('answers a blank query with the largest', () => {
		const found = index.find(' ', 40);
		expect(new Set(found.map(({ kind }) => kind))).toEqual(
			new Set(['operator', 'country', 'city'])
		);
		expect(found[0]).toEqual(country('US'));
	});
});

describe('sites', () => {
	it('narrows with every word', () => {
		const found = index.sites('equinix frankfurt').map((id) => siteOf.get(id));
		expect(found.length).toBeGreaterThan(5);
		for (const site of found) {
			expect(site?.operator).toBe('Equinix');
			expect(`${site?.city ?? ''} ${site?.name ?? ''}`).toContain('Frankfurt');
		}
	});

	it('has all sites of an operator or country', () => {
		const found = new Set(index.sites('germany'));
		for (const { id, country: code } of sites) if (code === 'DE') expect(found).toContain(id);
	});

	it('does not ask for the words every site could have', () => {
		expect(index.sites('google data center dublin')).toEqual(index.sites('google dublin'));
	});

	it('finds none for a blank query', () => {
		expect(index.sites(' ')).toEqual([]);
	});
});
