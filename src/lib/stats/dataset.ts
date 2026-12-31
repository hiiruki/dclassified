import { countryName, PRECISION_LABEL, STATUS_LABEL } from '../data/labels.ts';
import { operatorSlug } from '../data/operator.ts';
import {
	type Meta,
	PRECISIONS,
	type Precision,
	type Quality,
	type SiteIndex,
	type SiteProfile,
	STATUSES,
	type Status
} from '../data/schema.ts';

const TOP = 10;

export interface Measure {
	label: string;
	value: number;
	share: number;
}

export interface NamedMeasure extends Measure {
	key: string;
}

export interface RankedCountry {
	code: string;
	slug: string;
	name: string;
	sites: number;
	share: number;
}

export interface RankedOperator {
	slug: string;
	name: string;
	sites: number;
	share: number;
	/** Operators with a page have at least two sites. */
	linkable: boolean;
}

export interface CapacityCountry {
	code: string;
	slug: string;
	name: string;
	capacityMw: number;
	sites: number;
	share: number;
}

export interface LargestSite {
	id: number;
	slug: string | null;
	name: string | null;
	operator: string | null;
	country: string;
	countryName: string;
	status: Status;
	capacityMw: number;
}

export interface CapacityStatus {
	key: Status;
	label: string;
	sites: number;
	totalMw: number;
	share: number;
}

export interface DatasetStats {
	generated: string;
	total: number;
	operators: number;
	countries: number;
	buildingOutlines: number;
	coverage: NamedMeasure[];
	precision: (NamedMeasure & { key: Precision })[];
	status: (NamedMeasure & { key: Status })[];
	capacity: {
		known: number;
		totalMw: number;
		medianMw: number | null;
		maxMw: number | null;
		byStatus: CapacityStatus[];
		buckets: Measure[];
	};
	pue: {
		known: number;
		median: number | null;
		p90: number | null;
		buckets: Measure[];
	};
	years: {
		known: number;
		median: number | null;
		buckets: Measure[];
	};
	topCountries: RankedCountry[];
	topOperators: RankedOperator[];
	topCapacityCountries: CapacityCountry[];
	topSites: LargestSite[];
}

const COVERAGE_FIELDS: readonly (readonly [string, string])[] = [
	['capacityMw', 'Capacity'],
	['yearBuilt', 'Year built'],
	['pue', 'PUE'],
	['tier', 'Tier'],
	['technicalSpace', 'Technical space'],
	['certifications', 'Certifications'],
	['description', 'Description'],
	['security', 'Security details'],
	['website', 'Website'],
	['photos', 'Photos']
];

interface Bucket {
	label: string;
	matches: (value: number) => boolean;
}

const CAPACITY_BUCKETS: readonly Bucket[] = [
	{ label: 'Under 1 MW', matches: (value) => value < 1 },
	{ label: '1 to under 10 MW', matches: (value) => value >= 1 && value < 10 },
	{ label: '10 to under 50 MW', matches: (value) => value >= 10 && value < 50 },
	{ label: '50 MW or more', matches: (value) => value >= 50 }
];

const PUE_BUCKETS: readonly Bucket[] = [
	{ label: '1.2 or lower', matches: (value) => value <= 1.2 },
	{ label: 'Over 1.2 to 1.4', matches: (value) => value > 1.2 && value <= 1.4 },
	{ label: 'Over 1.4 to 1.6', matches: (value) => value > 1.4 && value <= 1.6 },
	{ label: 'Over 1.6', matches: (value) => value > 1.6 }
];

const YEAR_BUCKETS: readonly Bucket[] = [
	{ label: 'Before 1990', matches: (value) => value < 1990 },
	{ label: '1990–1999', matches: (value) => value >= 1990 && value < 2000 },
	{ label: '2000–2009', matches: (value) => value >= 2000 && value < 2010 },
	{ label: '2010–2019', matches: (value) => value >= 2010 && value < 2020 },
	{ label: '2020–2029', matches: (value) => value >= 2020 && value < 2030 },
	{ label: '2030 or later', matches: (value) => value >= 2030 }
];

function median(sorted: number[]): number | null {
	if (sorted.length === 0) return null;
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
		: (sorted[middle] ?? null);
}

/** Nearest-rank percentile on an ascending list. */
function percentile(sorted: number[], fraction: number): number | null {
	if (sorted.length === 0) return null;
	const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
	return sorted[index] ?? null;
}

function bucketMeasures(values: number[], buckets: readonly Bucket[]): Measure[] {
	const total = values.length;
	return buckets.map(({ label, matches }) => {
		const value = values.filter(matches).length;
		return { label, value, share: total === 0 ? 0 : value / total };
	});
}

function topCounts(counts: Map<string, number>, limit = TOP): [string, number][] {
	return [...counts]
		.toSorted(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b, 'en'))
		.slice(0, limit);
}

export interface DatasetStatsInput {
	meta: Meta;
	quality: Quality;
	index: SiteIndex;
	profile: SiteProfile;
	/** Slugs to link the largest sites. */
	slugs?: ReadonlyMap<number, string>;
}

/** Build-time summary of the published dataset. Derived only from published values. */
export function summarizeDataset({
	meta,
	quality,
	index,
	profile,
	slugs
}: DatasetStatsInput): DatasetStats {
	const profileById = new Map(profile.map((entry) => [entry[0], entry]));
	const capacities: number[] = [];
	const pues: number[] = [];
	const years: number[] = [];
	const countries = new Map<string, number>();
	const operators = new Map<string, number>();
	const capacityCountries = new Map<string, { capacityMw: number; sites: number }>();
	const capacityByStatus = new Map<Status, { sites: number; totalMw: number }>();
	const largest: LargestSite[] = [];
	let totalMw = 0;

	for (const site of index.sites) {
		const [id, name, operatorIndex, countryIndex, statusIndex] = site;
		const code = index.countries[countryIndex];
		if (!code) continue;
		const status = STATUSES[statusIndex] ?? 'operating';
		countries.set(code, (countries.get(code) ?? 0) + 1);
		const operator = operatorIndex >= 0 ? index.operators[operatorIndex] : undefined;
		if (operator) operators.set(operator, (operators.get(operator) ?? 0) + 1);

		const facts = profileById.get(id);
		if (!facts) continue;
		const [, capacityMw, pue, yearBuilt] = facts;
		if (capacityMw !== null) {
			capacities.push(capacityMw);
			totalMw += capacityMw;
			const country = capacityCountries.get(code) ?? { capacityMw: 0, sites: 0 };
			country.capacityMw += capacityMw;
			country.sites++;
			capacityCountries.set(code, country);
			const statusTotal = capacityByStatus.get(status) ?? { sites: 0, totalMw: 0 };
			statusTotal.sites++;
			statusTotal.totalMw += capacityMw;
			capacityByStatus.set(status, statusTotal);
			largest.push({
				id,
				slug: slugs?.get(id) ?? null,
				name: name ?? null,
				operator: operator ?? null,
				country: code,
				countryName: countryName(code),
				status,
				capacityMw
			});
		}
		if (pue !== null) pues.push(pue);
		if (yearBuilt !== null) years.push(yearBuilt);
	}

	capacities.sort((a, b) => a - b);
	pues.sort((a, b) => a - b);
	years.sort((a, b) => a - b);

	return {
		generated: meta.generated,
		total: meta.total,
		operators: meta.operators,
		countries: meta.countries,
		buildingOutlines: meta.precision.building,
		coverage: COVERAGE_FIELDS.map(([key, label]) => {
			const value = quality.fields[key] ?? 0;
			return { key, label, value, share: meta.total === 0 ? 0 : value / meta.total };
		}),
		precision: PRECISIONS.map((precision) => {
			const value = meta.precision[precision];
			return {
				key: precision,
				label: PRECISION_LABEL[precision],
				value,
				share: meta.total === 0 ? 0 : value / meta.total
			};
		}),
		status: STATUSES.map((status) => {
			const value = meta.status[status];
			return {
				key: status,
				label: STATUS_LABEL[status],
				value,
				share: meta.total === 0 ? 0 : value / meta.total
			};
		}),
		capacity: {
			known: capacities.length,
			totalMw,
			medianMw: median(capacities),
			maxMw: capacities.at(-1) ?? null,
			byStatus: STATUSES.map((status) => {
				const row = capacityByStatus.get(status) ?? { sites: 0, totalMw: 0 };
				return {
					key: status,
					label: STATUS_LABEL[status],
					sites: row.sites,
					totalMw: row.totalMw,
					share: totalMw === 0 ? 0 : row.totalMw / totalMw
				};
			}),
			buckets: bucketMeasures(capacities, CAPACITY_BUCKETS)
		},
		pue: {
			known: pues.length,
			median: median(pues),
			p90: percentile(pues, 0.9),
			buckets: bucketMeasures(pues, PUE_BUCKETS)
		},
		years: {
			known: years.length,
			median: median(years),
			buckets: bucketMeasures(years, YEAR_BUCKETS)
		},
		topCountries: topCounts(countries).map(([code, sites]) => ({
			code,
			slug: code.toLowerCase(),
			name: countryName(code),
			sites,
			share: meta.total === 0 ? 0 : sites / meta.total
		})),
		topOperators: topCounts(operators).map(([name, sites]) => ({
			slug: operatorSlug(name),
			name,
			sites,
			share: meta.total === 0 ? 0 : sites / meta.total,
			linkable: sites > 1
		})),
		topCapacityCountries: [...capacityCountries]
			.map(([code, value]) => ({
				code,
				slug: code.toLowerCase(),
				name: countryName(code),
				capacityMw: value.capacityMw,
				sites: value.sites,
				share: totalMw === 0 ? 0 : value.capacityMw / totalMw
			}))
			.toSorted((a, b) => b.capacityMw - a.capacityMw || a.name.localeCompare(b.name, 'en'))
			.slice(0, TOP),
		topSites: largest.toSorted((a, b) => b.capacityMw - a.capacityMw || a.id - b.id).slice(0, TOP)
	};
}
