import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
import { PRECISIONS, type Precision, STATUSES, type Status } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import { distanceMeters } from '#lib/facility/nearby.ts';

export const FACT_KEYS = ['capacity', 'pue', 'year', 'tier', 'security'] as const;
export type FactKey = (typeof FACT_KEYS)[number];

const FACT_LABEL: Record<FactKey, string> = {
	capacity: 'Capacity',
	pue: 'PUE',
	year: 'Year built',
	tier: 'Tier',
	security: 'Security'
};

const FACT_VALUE = {
	capacity: (site: Site) => site.capacityMw,
	pue: (site: Site) => site.pue,
	year: (site: Site) => site.yearBuilt,
	tier: (site: Site) => site.tier,
	security: (site: Site) =>
		site.securityCount && site.securityCount > 0 ? site.securityCount : null
} satisfies Record<FactKey, (site: Site) => number | string | null | undefined>;

/** Null or empty: any. A site has to match every part. */
export interface Filter {
	readonly operator: string | null;
	/** ISO 3166-1 alpha-2 */
	readonly country: string | null;
	/** City name as the sources write it. */
	readonly city: string | null;
	readonly status: readonly Status[];
	readonly precision: readonly Precision[];
	/** MW or more. Sites without a published capacity do not match. */
	readonly minCapacity: number | null;
	/** At most this PUE. */
	readonly maxPue: number | null;
	/** Opened in or before this year. */
	readonly built: number | null;
	readonly tier: string | null;
	readonly security: boolean;
	/** Facts that must be published. */
	readonly known: readonly FactKey[];
	/** Facts that must be missing. */
	readonly missing: readonly FactKey[];
	/** Straight-line radius around a point, in kilometres. */
	readonly near: Near | null;
}

export interface Near {
	lat: number;
	lon: number;
	km: number;
}

export const NO_FILTER: Filter = {
	operator: null,
	country: null,
	city: null,
	status: [],
	precision: [],
	minCapacity: null,
	maxPue: null,
	built: null,
	tier: null,
	security: false,
	known: [],
	missing: [],
	near: null
};

export const isFiltered = (filter: Filter): boolean =>
	filter.operator !== null ||
	filter.country !== null ||
	filter.city !== null ||
	filter.status.length > 0 ||
	filter.precision.length > 0 ||
	filter.minCapacity !== null ||
	filter.maxPue !== null ||
	filter.built !== null ||
	filter.tier !== null ||
	filter.security ||
	filter.known.length > 0 ||
	filter.missing.length > 0 ||
	filter.near !== null;

const allows = <T>(chosen: readonly T[], value: T) => chosen.length === 0 || chosen.includes(value);

const hasFact = (site: Site, key: FactKey) => FACT_VALUE[key](site) != null;

const matches = (site: Site, filter: Filter) =>
	(filter.operator === null || site.operator === filter.operator) &&
	(filter.country === null || site.country === filter.country) &&
	(filter.city === null || site.city === filter.city) &&
	allows(filter.status, site.status) &&
	allows(filter.precision, site.precision) &&
	(filter.minCapacity === null ||
		(site.capacityMw != null && site.capacityMw >= filter.minCapacity)) &&
	(filter.maxPue === null || (site.pue != null && site.pue <= filter.maxPue)) &&
	(filter.built === null || (site.yearBuilt != null && site.yearBuilt <= filter.built)) &&
	(filter.tier === null || site.tier === filter.tier) &&
	(!filter.security || (site.securityCount ?? 0) > 0) &&
	filter.known.every((key) => hasFact(site, key)) &&
	filter.missing.every((key) => !hasFact(site, key)) &&
	(filter.near === null ||
		distanceMeters(site.position, [filter.near.lon, filter.near.lat]) <= filter.near.km * 1000);

export const applyFilter = (sites: Site[], filter: Filter): Site[] =>
	isFiltered(filter) ? sites.filter((site) => matches(site, filter)) : sites;

/** How many sites each choice leads to, given what is chosen in the other parts. */
interface Choices {
	operator: Map<string, number>;
	country: Map<string, number>;
	status: Map<Status, number>;
	precision: Map<Precision, number>;
	tier: Map<string, number>;
	built: Map<number, number>;
}

export function choices(sites: Site[], filter: Filter): Choices {
	function tally<K extends 'operator' | 'country' | 'status' | 'precision'>(part: K) {
		const others = { ...filter, [part]: NO_FILTER[part] };
		const counts = new Map<NonNullable<Site[K]>, number>();
		for (const site of sites) {
			const value = site[part];
			if (value !== null && matches(site, others)) counts.set(value, (counts.get(value) ?? 0) + 1);
		}
		return counts;
	}
	const tier = new Map<string, number>();
	const exact = new Map<number, number>();
	for (const site of sites) {
		if (site.tier != null && matches(site, { ...filter, tier: null })) {
			tier.set(site.tier, (tier.get(site.tier) ?? 0) + 1);
		}
		if (site.yearBuilt != null && matches(site, { ...filter, built: null })) {
			exact.set(site.yearBuilt, (exact.get(site.yearBuilt) ?? 0) + 1);
		}
	}
	const built = new Map<number, number>();
	if (exact.size > 0) {
		const years = [...exact.keys()];
		let total = 0;
		for (let year = Math.min(...years); year <= Math.max(...years); year++) {
			total += exact.get(year) ?? 0;
			built.set(year, total);
		}
	}
	return {
		operator: tally('operator'),
		country: tally('country'),
		status: tally('status'),
		precision: tally('precision'),
		tier,
		built
	};
}

/** The filter in words, for the log and for screen readers. */
export const describeFilter = ({
	operator,
	country,
	city,
	status,
	precision,
	minCapacity,
	maxPue,
	built,
	tier,
	security,
	known,
	missing,
	near
}: Filter): string =>
	[
		operator,
		country && countryName(country),
		city,
		status.map((value) => STATUS_LABEL[value]).join(' or '),
		precision.length > 0 &&
			`${precision.map((value) => PRECISION_LABEL[value]).join(' or ')} precision`,
		minCapacity !== null && `${minCapacity}+ MW`,
		maxPue !== null && `PUE ≤ ${maxPue}`,
		built !== null && `Built by ${built}`,
		tier,
		security && 'Has security',
		known.length > 0 && `${known.map((key) => FACT_LABEL[key]).join(', ')} published`,
		missing.length > 0 && `${missing.map((key) => FACT_LABEL[key]).join(', ')} missing`,
		near !== null && `Within ${near.km} km straight-line of ${near.lat}, ${near.lon}`
	]
		.filter(Boolean)
		.join(', ') || 'None';

/** In the order of `known`, so the same filter always has the same address. */
const listed = <T extends string>(text: string | null, known: readonly T[]): T[] => {
	const values = text?.split(',') ?? [];
	return known.filter((value) => values.includes(value));
};

const numberIn = (value: string | null, min: number, max: number): number | null => {
	if (!value) return null;
	const number = Number(value);
	return Number.isFinite(number) && number >= min && number <= max ? number : null;
};

const numberText = (value: number, digits = 5) => String(Number(value.toFixed(digits)));

export const readNear = (value: string | null): Near | null => {
	if (!value) return null;
	const parts = value.split(',').map(Number);
	if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null;
	const [lat, lon, km] = parts as [number, number, number];
	if (lat < -90 || lat > 90 || lon < -180 || lon > 180 || km <= 0 || km > 20_000) return null;
	return { lat, lon, km };
};

export const writeNear = ({ lat, lon, km }: Near): string =>
	`${numberText(lat)},${numberText(lon)},${numberText(km, 3)}`;

/** Takes what it understands and leaves the rest. */
export const readFilter = (params: URLSearchParams): Filter => ({
	operator: params.get('operator') || null,
	country: params.get('country')?.toUpperCase() || null,
	city: params.get('city') || null,
	status: listed(params.get('status'), STATUSES),
	precision: listed(params.get('precision'), PRECISIONS),
	minCapacity: numberIn(params.get('capacity'), 0.01, 100_000),
	maxPue: numberIn(params.get('pue'), 1, 10),
	built: numberIn(params.get('built'), 1800, 2100),
	tier: params.get('tier') || null,
	security: params.get('security') === '1',
	known: listed(params.get('known'), FACT_KEYS),
	missing: listed(params.get('missing'), FACT_KEYS),
	near: readNear(params.get('near'))
});

export function writeFilter(params: URLSearchParams, filter: Filter): void {
	const values = {
		operator: filter.operator,
		country: filter.country,
		city: filter.city,
		status: filter.status.join(','),
		precision: filter.precision.join(','),
		capacity: filter.minCapacity === null ? null : String(filter.minCapacity),
		pue: filter.maxPue === null ? null : String(filter.maxPue),
		built: filter.built === null ? null : String(filter.built),
		tier: filter.tier,
		security: filter.security ? '1' : null,
		known: filter.known.join(','),
		missing: filter.missing.join(','),
		near: filter.near ? writeNear(filter.near) : null
	};
	for (const [name, value] of Object.entries(values)) {
		if (value) params.set(name, value);
		else params.delete(name);
	}
}

export const FILTER_PRESETS = [
	{ label: 'Exact buildings', filter: { ...NO_FILTER, precision: ['building'] } },
	{
		label: 'Operating with capacity',
		filter: { ...NO_FILTER, status: ['operating'], known: ['capacity'] }
	},
	{ label: 'Under construction', filter: { ...NO_FILTER, status: ['construction'] } },
	{ label: 'PUE unknown', filter: { ...NO_FILTER, missing: ['pue'] } },
	{ label: 'Year unknown', filter: { ...NO_FILTER, missing: ['year'] } },
	{ label: 'Tier recorded', filter: { ...NO_FILTER, known: ['tier'] } },
	{ label: 'Security recorded', filter: { ...NO_FILTER, known: ['security'] } }
] as const satisfies readonly { label: string; filter: Filter }[];
