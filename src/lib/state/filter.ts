import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
import { PRECISIONS, type Precision, STATUSES, type Status } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';

/** Null or empty: any. A site has to match every part. */
export interface Filter {
	readonly operator: string | null;
	/** ISO 3166-1 alpha-2 */
	readonly country: string | null;
	readonly status: readonly Status[];
	readonly precision: readonly Precision[];
}

export const NO_FILTER: Filter = { operator: null, country: null, status: [], precision: [] };

export const isFiltered = ({ operator, country, status, precision }: Filter): boolean =>
	operator !== null || country !== null || status.length > 0 || precision.length > 0;

const allows = <T>(chosen: readonly T[], value: T) => chosen.length === 0 || chosen.includes(value);

const matches = (site: Site, { operator, country, status, precision }: Filter) =>
	(operator === null || site.operator === operator) &&
	(country === null || site.country === country) &&
	allows(status, site.status) &&
	allows(precision, site.precision);

export const applyFilter = (sites: Site[], filter: Filter): Site[] =>
	isFiltered(filter) ? sites.filter((site) => matches(site, filter)) : sites;

/** How many sites each choice leads to, given what is chosen in the other parts. */
interface Choices {
	operator: Map<string, number>;
	country: Map<string, number>;
	status: Map<Status, number>;
	precision: Map<Precision, number>;
}

export function choices(sites: Site[], filter: Filter): Choices {
	function tally<K extends keyof Filter>(part: K) {
		const others = { ...filter, [part]: NO_FILTER[part] };
		const counts = new Map<NonNullable<Site[K]>, number>();
		for (const site of sites) {
			const value = site[part];
			if (value !== null && matches(site, others)) counts.set(value, (counts.get(value) ?? 0) + 1);
		}
		return counts;
	}
	return {
		operator: tally('operator'),
		country: tally('country'),
		status: tally('status'),
		precision: tally('precision')
	};
}

/** The filter in words, for the log and for screen readers. */
export const describeFilter = ({ operator, country, status, precision }: Filter): string =>
	[
		operator,
		country && countryName(country),
		status.map((value) => STATUS_LABEL[value]).join(' or '),
		precision.length > 0 &&
			`${precision.map((value) => PRECISION_LABEL[value]).join(' or ')} precision`
	]
		.filter(Boolean)
		.join(', ') || 'None';

/** In the order of `known`, so the same filter always has the same address. */
const listed = <T extends string>(text: string | null, known: readonly T[]): T[] => {
	const values = text?.split(',') ?? [];
	return known.filter((value) => values.includes(value));
};

/** Takes what it understands and leaves the rest. */
export const readFilter = (params: URLSearchParams): Filter => ({
	operator: params.get('operator') || null,
	country: params.get('country')?.toUpperCase() || null,
	status: listed(params.get('status'), STATUSES),
	precision: listed(params.get('precision'), PRECISIONS)
});

export function writeFilter(params: URLSearchParams, filter: Filter): void {
	const values = {
		operator: filter.operator,
		country: filter.country,
		status: filter.status.join(','),
		precision: filter.precision.join(',')
	};
	for (const [name, value] of Object.entries(values)) {
		if (value) params.set(name, value);
		else params.delete(name);
	}
}
