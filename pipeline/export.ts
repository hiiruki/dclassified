import { gzipSync } from 'node:zlib';
import { operatorSlug } from '../src/lib/data/operator.ts';
import {
	type ChangeEntry,
	type Facility,
	type IdMap,
	type Logos,
	type Meta,
	PRECISIONS,
	type Quality,
	type SearchIndex,
	type SiteIndex,
	type SiteProfile,
	STATUSES
} from '../src/lib/data/schema.ts';
import type { Review } from './dedupe.ts';
import { round } from './geo.ts';
import { groupOperators } from './operators.ts';

const MAX_DROP = 0.05;
const MAX_INDEX_GZIP = 800 * 1024;
const DETAIL_CHUNK = 6 * 1024 * 1024;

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
/** The compact filterable facts, one row per active site in index order. */
export function buildProfile(active: Facility[]): SiteProfile {
	return active.map(({ id, capacityMw, pue, yearBuilt, tier, security }) => [
		id,
		capacityMw?.[0]?.value ?? null,
		pue?.[0]?.value ?? null,
		yearBuilt?.[0]?.value ?? null,
		tier?.[0]?.value ?? null,
		security?.[0]?.value.length || null
	]);
}

/** How complete the published records are, by field and by source. */
export function buildQuality(active: Facility[], reviews: number, generated: string): Quality {
	const names = [
		'name',
		'operator',
		'address',
		'city',
		'capacityMw',
		'pue',
		'yearBuilt',
		'tier',
		'technicalSpace',
		'description',
		'security',
		'photos',
		'website',
		'certifications',
		'datasheet'
	] as const;
	const fields = Object.fromEntries(
		names.map((name) => [
			name,
			active.filter((facility) => {
				const claims = facility[name];
				return Array.isArray(claims) && claims.length > 0;
			}).length
		])
	) as Record<string, number>;
	const sources: Record<string, number> = {};
	for (const facility of active) {
		for (const source of new Set(facility.refs.map((ref) => ref.split(':')[0] ?? ''))) {
			if (source) sources[source] = (sources[source] ?? 0) + 1;
		}
	}
	return { generated, total: active.length, fields, sources, reviews };
}

/** A compact API record: enough to list, map and link to the full page. */
function lightRecord(facility: Facility, slug: string | undefined, shown?: string) {
	const { id, name, operator, city, country, status, location } = facility;
	return {
		id,
		...(slug && { slug }),
		name: name[0]?.value ?? null,
		operator: shown ?? operator[0]?.value ?? null,
		city: city[0]?.value ?? null,
		country,
		status: status[0]?.value ?? 'operating',
		precision: location.precision,
		position: location.position,
		capacityMw: facility.capacityMw?.[0]?.value ?? null,
		pue: facility.pue?.[0]?.value ?? null,
		yearBuilt: facility.yearBuilt?.[0]?.value ?? null,
		tier: facility.tier?.[0]?.value ?? null,
		security: facility.security?.[0]?.value ?? [],
		description: facility.description?.[0]?.value ?? null,
		website: facility.website[0]?.value ?? null
	};
}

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
	logos: Logos = {},
	changes: ChangeEntry[] = []
): Map<string, string> {
	const active = facilities.filter(({ removed }) => removed === null);
	const slugs = new Map(ids.map(({ id, slug }) => [id, slug]));
	const profile = buildProfile(active);
	const quality = buildQuality(active, reviews.length, meta.generated);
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
		['static/data/profile.json', `${lines(profile)}\n`],
		['static/data/quality.json', `${JSON.stringify(quality)}\n`],
		['static/data/meta.json', `${JSON.stringify(meta)}\n`],
		['static/data/logos.json', `${JSON.stringify(logos)}\n`]
	]);
	const detailsIndex: Record<string, string> = {};
	for (const country of unique(facilities.map((facility) => facility.country))) {
		const records = facilities.filter((facility) => facility.country === country);
		const chunks: Facility[][] = [];
		let current: Facility[] = [];
		let size = 0;
		for (const record of records) {
			const length = JSON.stringify(record).length + 2;
			if (current.length > 0 && size + length > DETAIL_CHUNK) {
				chunks.push(current);
				current = [];
				size = 0;
			}
			current.push(record);
			size += length;
		}
		if (current.length > 0) chunks.push(current);
		if (chunks.length === 1) {
			files.set(`static/data/details/${country}.json`, `${lines(chunks[0] ?? [])}\n`);
		} else {
			for (const [index, chunk] of chunks.entries()) {
				const file = `${country}-${index + 1}.json`;
				files.set(`static/data/details/${file}`, `${lines(chunk)}\n`);
				for (const record of chunk) detailsIndex[record.id] = file;
			}
		}
	}
	if (Object.keys(detailsIndex).length > 0) {
		files.set('static/data/details-index.json', `${JSON.stringify(detailsIndex)}\n`);
	}
	// Light JSON per country and per operator with more than one site, for research and exports.
	const byCountry = Map.groupBy(active, (facility) => facility.country);
	for (const [country, records] of byCountry) {
		files.set(
			`static/data/countries/${country}.json`,
			`${lines(records.map((record) => lightRecord(record, slugs.get(record.id))))}\n`
		);
	}
	const shownOperators = groupOperators(active);
	const byOperator = Map.groupBy(
		active,
		(facility) => shownOperators.get(facility.operator[0]?.value ?? '') ?? ''
	);
	for (const [operator, records] of byOperator) {
		if (!operator || records.length < 2) continue;
		const slug = operatorSlug(operator);
		files.set(
			`static/data/operators/${slug}.json`,
			`${lines(records.map((record) => lightRecord(record, slugs.get(record.id), operator)))}\n`
		);
	}
	if (changes.length > 0) {
		files.set('data/changes.json', `${lines(changes)}\n`);
		files.set('static/data/changes.json', `${lines(changes)}\n`);
	}
	files.set(
		'static/data/slugs.json',
		`${JSON.stringify(Object.fromEntries(ids.map(({ slug, id }) => [slug, id])))}\n`
	);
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
