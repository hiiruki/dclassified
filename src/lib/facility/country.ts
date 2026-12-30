import { readdir, readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { countryName } from '#lib/data/labels.ts';
import { PRECISIONS, type Precision, SiteIndexSchema } from '#lib/data/schema.ts';

const CountrySiteSchema = v.object({
	id: v.number(),
	name: v.nullable(v.string()),
	operator: v.nullable(v.string()),
	city: v.nullable(v.string()),
	precision: v.picklist(PRECISIONS),
	capacityMw: v.nullable(v.number()),
	pue: v.nullable(v.number()),
	yearBuilt: v.nullable(v.number())
});
const CountrySitesSchema = v.array(CountrySiteSchema);
export type CountrySite = v.InferOutput<typeof CountrySiteSchema>;

export interface CountryPage {
	/** ISO 3166-1 alpha-2, uppercase. */
	code: string;
	/** Lowercase code used in the address. */
	slug: string;
	name: string;
	total: number;
	operators: number;
	topOperators: [string, number][];
	topCities: [string, number][];
	precision: Record<Precision, number>;
	capacity: number;
	pue: number;
	yearBuilt: number;
	unnamedOperators: number;
	unnamedCities: number;
}

/** Counts names, largest first, then alphabetically. */
function top(counts: Map<string, number>, limit = 10): [string, number][] {
	return [...counts]
		.toSorted(([a, amountA], [b, amountB]) => amountB - amountA || a.localeCompare(b))
		.slice(0, limit);
}

/** Build-time summary of the light country file, without anything a file does not say. */
export function summarizeCountry(code: string, sites: CountrySite[]): CountryPage {
	const precision: Record<Precision, number> = { building: 0, address: 0, city: 0, country: 0 };
	const operators = new Map<string, number>();
	const cities = new Map<string, number>();
	let unnamedOperators = 0;
	let unnamedCities = 0;
	let capacity = 0;
	let pue = 0;
	let yearBuilt = 0;

	for (const site of sites) {
		precision[site.precision]++;
		if (site.operator) operators.set(site.operator, (operators.get(site.operator) ?? 0) + 1);
		else unnamedOperators++;
		if (site.city) cities.set(site.city, (cities.get(site.city) ?? 0) + 1);
		else unnamedCities++;
		if (site.capacityMw !== null) capacity++;
		if (site.pue !== null) pue++;
		if (site.yearBuilt !== null) yearBuilt++;
	}

	return {
		code,
		slug: code.toLowerCase(),
		name: countryName(code),
		total: sites.length,
		operators: operators.size,
		topOperators: top(operators),
		topCities: top(cities),
		precision,
		capacity,
		pue,
		yearBuilt,
		unnamedOperators,
		unnamedCities
	};
}

/** Largest countries first, then alphabetically. */
export function countryList(pages: Map<string, CountryPage>): CountryPage[] {
	return [...pages.values()].toSorted(
		(a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en')
	);
}

let pages: Promise<Map<string, CountryPage>> | undefined;

/** Build time only, like the pages themselves. Reads the light files the site already publishes. */
export function countryPages(): Promise<Map<string, CountryPage>> {
	pages ??= (async () => {
		const index = v.parse(
			SiteIndexSchema,
			JSON.parse(await readFile('static/data/index.json', 'utf8'))
		);
		// The index holds the operator name the filter uses; the light file has the raw claim.
		const shown = new Map(
			index.sites.map(([id, , operator]) => [id, index.operators[operator] ?? null])
		);
		const files = (await readdir('static/data/countries')).filter((name) => name.endsWith('.json'));
		const entries = await Promise.all(
			files.map(async (file) => {
				const code = file.slice(0, -'.json'.length);
				const text = await readFile(`static/data/countries/${file}`, 'utf8');
				const sites = v
					.parse(CountrySitesSchema, JSON.parse(text))
					.map((site) => ({ ...site, operator: shown.get(site.id) ?? site.operator }));
				return [code, summarizeCountry(code, sites)] as const;
			})
		);
		return new Map(entries);
	})();
	return pages;
}
