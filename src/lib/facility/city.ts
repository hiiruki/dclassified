import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { IdMapSchema, SiteIndexSchema, SiteProfileSchema } from '#lib/data/schema.ts';
import { decodeSites, siteTitle } from '#lib/data/sites.ts';

export interface CitySite {
	id: number;
	slug: string;
	name: string;
	operator: string | null;
	capacityMw: number | null;
}

export interface CityPage {
	/** Country code and URL-safe city name in the path: /city/<country>/<slug>. */
	country: string;
	countrySlug: string;
	slug: string;
	name: string;
	total: number;
	operators: number;
	topOperators: [string, number][];
	precision: Record<'building' | 'address' | 'city' | 'country', number>;
	capacity: number;
	pue: number;
	yearBuilt: number;
	/** Largest published capacities first, then by name. Limited to 50 in the view. */
	sites: CitySite[];
}

/** Stable address of a city: lowercase ASCII words joined by hyphens. */
export function citySlug(name: string): string {
	const slug = name
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	return slug || 'city';
}

const top = (counts: Map<string, number>, limit = 10): [string, number][] =>
	[...counts]
		.toSorted(([a, amountA], [b, amountB]) => amountB - amountA || a.localeCompare(b))
		.slice(0, limit);

let pages: Promise<Map<string, CityPage>> | undefined;

/** Build time only. Active sites with a city on record, grouped by country and city name. */
export function cityPages(): Promise<Map<string, CityPage>> {
	pages ??= (async () => {
		const index = v.parse(
			SiteIndexSchema,
			JSON.parse(await readFile('static/data/index.json', 'utf8'))
		);
		const profile = v.parse(
			SiteProfileSchema,
			JSON.parse(await readFile('static/data/profile.json', 'utf8'))
		);
		const ids = v.parse(IdMapSchema, JSON.parse(await readFile('data/ids.json', 'utf8')));
		const slugOf = new Map(ids.map(({ id, slug }) => [id, slug]));
		const sites = decodeSites(index, profile);
		const groups = new Map<string, CityPage>();

		for (const site of sites) {
			const name = site.city;
			if (!name) continue;
			const key = `${site.country}:${name}`;
			let page = groups.get(key);
			if (!page) {
				page = {
					country: site.country,
					countrySlug: site.country.toLowerCase(),
					slug: '',
					name,
					total: 0,
					operators: 0,
					topOperators: [],
					precision: { building: 0, address: 0, city: 0, country: 0 },
					capacity: 0,
					pue: 0,
					yearBuilt: 0,
					sites: []
				};
				groups.set(key, page);
			}
			page.total++;
			page.precision[site.precision]++;
			if (site.capacityMw != null) page.capacity++;
			if (site.pue != null) page.pue++;
			if (site.yearBuilt != null) page.yearBuilt++;
			page.sites.push({
				id: site.id,
				slug: slugOf.get(site.id) ?? '',
				name: siteTitle(site),
				operator: site.operator,
				capacityMw: site.capacityMw ?? null
			});
		}

		// Names collapsing to one slug keep the shortest first, then the rest get a number.
		const byCountry = Map.groupBy(groups.values(), ({ country }) => country);
		for (const list of byCountry.values()) {
			const bySlug = Map.groupBy(list, ({ name }) => citySlug(name));
			for (const [base, same] of bySlug) {
				same.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name));
				same.forEach((page, i) => {
					page.slug = i === 0 ? base : `${base}-${i + 1}`;
				});
			}
		}

		const result = new Map<string, CityPage>();
		for (const page of groups.values()) {
			const operators = new Map<string, number>();
			for (const site of page.sites) {
				if (site.operator) operators.set(site.operator, (operators.get(site.operator) ?? 0) + 1);
			}
			page.operators = operators.size;
			page.topOperators = top(operators);
			page.sites = page.sites
				.filter(({ slug }) => slug !== '')
				.toSorted(
					(a, b) =>
						(b.capacityMw ?? -1) - (a.capacityMw ?? -1) ||
						a.name.localeCompare(b.name, 'en') ||
						a.id - b.id
				)
				.slice(0, 50);
			result.set(`${page.countrySlug}/${page.slug}`, page);
		}
		return result;
	})();
	return pages;
}

/** Map key for the source country and city name a site carries. */
export const cityKey = (country: string, name: string) => `${country}:${name}`;
