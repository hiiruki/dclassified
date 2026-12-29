import type { Facility } from './schema.ts';

/** A stable, ASCII-only part of an operator page address. */
export function operatorSlug(name: string): string {
	const plain = name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
	const slug = (plain.match(/[a-z0-9]+/g) ?? []).join('-');
	if (slug) return slug;
	let hash = 2166136261;
	for (const code of name) {
		hash ^= code.codePointAt(0) ?? 0;
		hash = Math.imul(hash, 16777619);
	}
	return `operator-${(hash >>> 0).toString(16)}`;
}

export interface OperatorSummary {
	name: string;
	slug: string;
	sites: Facility[];
	countries: Map<string, Facility[]>;
	capacityMw: number;
	capacitySites: number;
	years: Map<number, number>;
}

/** Everything the page of one operator shows; active sites only. */
export function operatorSummaries(
	facilities: Facility[],
	displayed?: Map<number, string>
): Map<string, OperatorSummary> {
	const groups = new Map<string, Facility[]>();
	for (const facility of facilities) {
		if (facility.removed !== null) continue;
		const name = displayed?.get(facility.id) ?? facility.operator[0]?.value;
		if (!name) continue;
		const list = groups.get(name);
		if (list) list.push(facility);
		else groups.set(name, [facility]);
	}
	const out = new Map<string, OperatorSummary>();
	for (const [name, sites] of groups) {
		if (sites.length < 2) continue;
		const countries = new Map<string, Facility[]>();
		const exact = new Map<number, number>();
		let capacityMw = 0;
		let capacitySites = 0;
		for (const site of sites) {
			const country = countries.get(site.country);
			if (country) country.push(site);
			else countries.set(site.country, [site]);
			const year = site.yearBuilt?.[0]?.value;
			if (year !== undefined) exact.set(year, (exact.get(year) ?? 0) + 1);
			const capacity = site.capacityMw?.[0]?.value;
			if (capacity !== undefined) {
				capacityMw += capacity;
				capacitySites++;
			}
		}
		const years = new Map<number, number>();
		let running = 0;
		for (const year of [...exact.keys()].toSorted((a, b) => a - b)) {
			running += exact.get(year) ?? 0;
			years.set(year, running);
		}
		const slug = operatorSlug(name);
		out.set(slug, { name, slug, sites, countries, capacityMw, capacitySites, years });
	}
	return out;
}
