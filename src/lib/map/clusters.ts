import { countryName } from '#lib/data/labels.ts';
import { type Site, siteTitle } from '#lib/data/sites.ts';
import type { MapCluster } from './types.ts';

export interface ClusterFallback {
	count: number;
	capacityMw: number;
	knownCapacity: number;
}

function tally(values: string[], limit = 5): { name: string; count: number }[] {
	const counts = new Map<string, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts]
		.map(([name, count]) => ({ name, count }))
		.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'en'))
		.slice(0, limit);
}

/** What a cluster holds, from its leaves when they could be read and its properties otherwise. */
export function summarizeCluster(
	sites: Site[],
	fallback: ClusterFallback,
	center: [number, number],
	zoom: number
): MapCluster {
	const loaded = sites.length > 0;
	return {
		count: loaded ? sites.length : fallback.count,
		capacityMw: loaded
			? sites.reduce((sum, { capacityMw }) => sum + (capacityMw ?? 0), 0)
			: fallback.capacityMw,
		knownCapacity: loaded
			? sites.filter(({ capacityMw }) => capacityMw != null).length
			: fallback.knownCapacity,
		operators: tally(sites.map(({ operator }) => operator ?? 'No operator on record')),
		countries: tally(sites.map(({ country }) => countryName(country))),
		topSites: sites
			.toSorted(
				(a, b) =>
					(b.capacityMw ?? -1) - (a.capacityMw ?? -1) ||
					siteTitle(a).localeCompare(siteTitle(b), 'en', { numeric: true }) ||
					a.id - b.id
			)
			.slice(0, 5),
		siteIds: sites.map(({ id }) => id),
		center,
		zoom
	};
}
