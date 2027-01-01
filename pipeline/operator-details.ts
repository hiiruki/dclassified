import type { Facility, OperatorDetail, OperatorDetails } from '../src/lib/data/schema.ts';
import { operatorPhotoPath } from './photos.ts';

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
	'technical',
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
	const byWebsite = new Map<string, OperatorDetail[]>();
	for (const detail of details) {
		const list = byWebsite.get(detail.website) ?? [];
		list.push(detail);
		byWebsite.set(detail.website, list);
	}

	const shared = new Map<string, number>();
	for (const facility of active) {
		for (const { value } of facility.website) {
			shared.set(value, (shared.get(value) ?? 0) + 1);
		}
	}

	let touched = 0;
	for (const facility of active) {
		const entries = facility.website
			.filter(({ value }) => shared.get(value) === 1)
			.flatMap(({ value }) => byWebsite.get(value) ?? []);
		if (entries.length === 0) continue;

		let changed = false;
		for (const detail of entries) {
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
			if (detail.photos?.length) {
				const photos = detail.photos
					.map((url, index) => operatorPhotoPath(url, detail.website, index))
					.filter((path): path is string => path !== null);
				if (photos.length > 0) {
					const existing = facility.photos ?? [];
					const present = new Set(existing.map(({ value }) => value));
					const extra = photos
						.filter((path) => !present.has(path))
						.map((value) => ({ value, source: detail.source, accessed: detail.accessed }));
					if (extra.length > 0) {
						facility.photos = [...extra, ...existing];
						changed = true;
					}
				}
			}
		}
		if (changed) touched++;
	}
	return touched;
}
