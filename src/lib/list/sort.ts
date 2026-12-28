import { countryName } from '#lib/data/labels.ts';
import { PRECISIONS, STATUSES } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';

/** What each column sorts by. Null is not on public record. */
const VALUE = {
	name: ({ name, operator }: Site) => name ?? operator,
	operator: ({ operator }: Site) => operator,
	city: ({ city }: Site) => city,
	country: ({ country }: Site) => countryName(country),
	status: ({ status }: Site) => STATUSES.indexOf(status),
	precision: ({ precision }: Site) => PRECISIONS.indexOf(precision)
} satisfies Record<string, (site: Site) => string | number | null>;

export type Column = keyof typeof VALUE;

export const COLUMNS: [column: Column, label: string][] = [
	['name', 'Name'],
	['operator', 'Operator'],
	['city', 'City'],
	['country', 'Country'],
	['status', 'Status'],
	['precision', 'Precision']
];

export interface Sort {
	column: Column;
	descending: boolean;
}

/** The order of `localeCompare`, many times faster for thousands of names. */
const { compare } = new Intl.Collator('en', { numeric: true });

/** Missing values come last in both directions. Equal ones keep the order they had. */
export function sortSites(sites: Site[], { column, descending }: Sort): Site[] {
	const known: { site: Site; value: string | number }[] = [];
	const missing: Site[] = [];
	for (const site of sites) {
		const value = VALUE[column](site);
		if (value === null) missing.push(site);
		else known.push({ site, value });
	}
	const sign = descending ? -1 : 1;
	known.sort(
		({ value: a }, { value: b }) =>
			sign *
			(typeof a === 'number' && typeof b === 'number' ? a - b : compare(String(a), String(b)))
	);
	return [...known.map(({ site }) => site), ...missing];
}
