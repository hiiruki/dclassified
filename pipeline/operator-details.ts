import type { Facility, OperatorDetail, OperatorDetails } from '../src/lib/data/schema.ts';

const FIELDS = [
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'lotSize',
	'description',
	'certifications',
	'security',
	'datasheet'
] as const;

const DIRECTORY_SOURCE =
	/(?:^|\.)(?:datacentermap\.com|datacentreinfo\.com|baxtel\.com|peeringdb\.com|openstreetmap\.org)$/i;

function isDirectoryClaim(claim: { source: string }) {
	try {
		return DIRECTORY_SOURCE.test(new URL(claim.source).hostname);
	} catch {
		return false;
	}
}

function sameValue(left: unknown, right: unknown) {
	return JSON.stringify(left) === JSON.stringify(right);
}

/**
 * Adds facts read on a site's own page. An empty field is filled; a claim taken from a directory
 * snapshot is replaced in front by the operator's own value, while curated, OSM and other
 * operator claims keep their place. A page URL shared by more than one site is skipped.
 */
export function attachOperatorDetails(active: Facility[], details: OperatorDetails): number {
	const byWebsite = new Map<string, OperatorDetail>();
	for (const detail of details) {
		if (byWebsite.has(detail.website)) {
			throw new Error(`data/operator-details.json repeats ${detail.website}`);
		}
		byWebsite.set(detail.website, detail);
	}

	const shared = new Map<string, number>();
	for (const facility of active) {
		for (const { value } of facility.website) {
			shared.set(value, (shared.get(value) ?? 0) + 1);
		}
	}

	let touched = 0;
	for (const facility of active) {
		const detail = facility.website
			.map(({ value }) => byWebsite.get(value))
			.find((entry) => entry !== undefined);
		if (!detail || shared.get(detail.website) !== 1) continue;

		let changed = false;
		for (const field of FIELDS) {
			const value = detail[field];
			if (value === undefined || (Array.isArray(value) && value.length === 0)) continue;
			const existing = facility[field];
			const claim = { value, source: detail.source, accessed: detail.accessed };
			if (Array.isArray(existing) && existing.length > 0) {
				if (existing.some((entry) => sameValue(entry.value, value))) continue;
				if (existing.some((entry) => !isDirectoryClaim(entry))) continue;
				(facility as unknown as Record<string, unknown>)[field] = [claim, ...existing];
				changed = true;
				continue;
			}
			(facility as unknown as Record<string, unknown>)[field] = [claim];
			changed = true;
		}
		if (changed) touched++;
	}
	return touched;
}
