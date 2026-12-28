import { gzipSync } from 'node:zlib';
import {
	type Facility,
	type IdMap,
	type Logos,
	type Meta,
	PRECISIONS,
	type SearchIndex,
	type SiteIndex,
	STATUSES
} from '../src/lib/data/schema.ts';
import type { Review } from './dedupe.ts';
import { round } from './geo.ts';
import { groupOperators } from './operators.ts';

const MAX_DROP = 0.05;
const MAX_INDEX_GZIP = 800 * 1024;

/** One record per line: a changed site is a changed line. */
function lines(records: unknown[]): string {
	return `[\n${records.map((record) => JSON.stringify(record)).join(',\n')}\n]`;
}

function count<const K extends string>(keys: readonly K[], values: (K | undefined)[]) {
	return Object.fromEntries(
		keys.map((key) => [key, values.filter((value) => value === key).length])
	) as Record<K, number>;
}

function unique(values: (string | undefined)[]): string[] {
	return [...new Set(values.filter((value) => value !== undefined))].sort();
}

export function buildMeta(active: Facility[], generated: string): Meta {
	return {
		generated,
		total: active.length,
		operators: new Set(groupOperators(active).values()).size,
		countries: unique(active.map(({ country }) => country)).length,
		precision: count(
			PRECISIONS,
			active.map(({ location }) => location.precision)
		),
		status: count(
			STATUSES,
			active.map(({ status }) => status[0]?.value)
		)
	};
}

export function buildIndex(active: Facility[], ids: IdMap, generated: string): SiteIndex {
	const shown = groupOperators(active);
	const operators = unique([...shown.values()]);
	const countries = unique(active.map(({ country }) => country));
	const operatorAt = new Map(operators.map((operator, i) => [operator, i]));
	const cities = unique(active.map(({ city }) => city[0]?.value));
	const cityAt = new Map(cities.map((city, i) => [city, i]));
	return {
		generated,
		operators,
		countries,
		cities,
		sites: active.map(({ id, name, operator, city, country, status, location }) => [
			id,
			name[0]?.value ?? null,
			operatorAt.get(shown.get(operator[0]?.value ?? '') ?? '') ?? -1,
			countries.indexOf(country),
			STATUSES.indexOf(status[0]?.value ?? 'operating'),
			PRECISIONS.indexOf(location.precision),
			...round(location.position, 5),
			cityAt.get(city[0]?.value ?? '') ?? -1
		]),
		retired: ids.flatMap(({ id, mergedInto, removed }) =>
			removed ? [[id, mergedInto, removed] as [number, number | null, string]] : []
		)
	};
}

/** What a site can also be found by, beside what the site index says about it. */
export function buildSearch(active: Facility[], index: SiteIndex): SearchIndex {
	return active.flatMap(({ id, name, operator, city, address }, i) => {
		const shown = index.operators[index.sites[i]?.[2] ?? -1];
		const place = address[0]?.value ?? null;
		const known = new Set([name[0]?.value, city[0]?.value, shown, place]);
		const others = [...name, ...operator, ...city, ...address]
			.map(({ value }) => value)
			.filter((value) => !known.has(value));
		return place || others.length > 0 ? [[id, place, ...new Set(others)]] : [];
	});
}

/**
 * File path from the repository root to content, in the order to write them. The ID map is last: an
 * ID without a record would stop the next run, a record without an ID gets the same one again.
 */
export function buildFiles(
	facilities: Facility[],
	ids: IdMap,
	reviews: Review[],
	index: SiteIndex,
	search: SearchIndex,
	meta: Meta,
	logos: Logos = {}
): Map<string, string> {
	const indexText = `{"generated":${JSON.stringify(index.generated)},
"operators":${lines(index.operators)},
"countries":${JSON.stringify(index.countries)},
"cities":${lines(index.cities)},
"sites":${lines(index.sites)},
"retired":${JSON.stringify(index.retired)}}
`;
	const gzip = gzipSync(indexText).length;
	if (gzip > MAX_INDEX_GZIP)
		throw new Error(`The site index is ${gzip} bytes gzipped, over budget`);

	const files = new Map([
		['data/review.json', `${lines(reviews)}\n`],
		['static/data/index.json', indexText],
		['static/data/search.json', `${lines(search)}\n`],
		['static/data/meta.json', `${JSON.stringify(meta)}\n`],
		['static/data/logos.json', `${JSON.stringify(logos)}\n`]
	]);
	for (const country of unique(facilities.map((facility) => facility.country))) {
		const records = facilities.filter((facility) => facility.country === country);
		files.set(`static/data/details/${country}.json`, `${lines(records)}\n`);
	}
	files.set('data/ids.json', `${lines(ids)}\n`);
	return files;
}

/** Null when the new total is acceptable, otherwise why it is not. */
export function findDrop(previous: Meta | null, total: number): string | null {
	if (!previous || total >= previous.total * (1 - MAX_DROP)) return null;
	return `Active sites fell from ${previous.total} to ${total}, more than ${MAX_DROP * 100}%`;
}

/** Whether two versions of a file say the same once the days they were read are ignored. */
export function sameButDates(a: string, b: string): boolean {
	const undated = (text: string) =>
		text.replace(/"(accessed|checked|generated)":"\d{4}-\d{2}-\d{2}"/g, '"$1":""');
	return undated(a) === undated(b);
}
