import type { Facility } from '../src/lib/data/schema.ts';

/** Facts whose claims must agree: the displayed claim is the most trusted one. */
export const FACT_FIELDS = [
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'lotSize',
	'networks',
	'carriers',
	'ixs'
] as const;

/**
 * Drops conflicting lower-priority claims from directory snapshots for fact fields.
 * Claims are already ordered by trust (operator/curated, OSM, then directories), so
 * the first claim is the one displayed and kept; older disagreeing claims are removed.
 */
export function cleanFactClaims(active: Facility[]): number {
	let removed = 0;
	for (const facility of active) {
		for (const field of FACT_FIELDS) {
			const claims = facility[field];
			if (!Array.isArray(claims) || claims.length <= 1) continue;
			removed += claims.length - 1;
			(facility as unknown as Record<string, unknown>)[field] = [claims[0]];
		}
	}
	return removed;
}
