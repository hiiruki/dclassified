import type { Facility, LocationCheckFile } from '../src/lib/data/schema.ts';

/**
 * Applies a location correction only when the site's current location is still the exact one
 * that was checked. A source change after the check makes the correction stale and skips it.
 */
export function attachLocationChecks(active: Facility[], file: LocationCheckFile | null): number {
	if (!file) return 0;
	const byId = new Map(file.entries.map((entry) => [entry.id, entry]));
	let corrected = 0;
	for (const facility of active) {
		const entry = byId.get(facility.id);
		if (!entry?.correction || entry.verdict !== 'corrected') continue;
		if (facility.address[0]?.value !== entry.address) continue;
		const [lon, lat] = facility.location.position;
		if (
			facility.location.precision !== entry.precision ||
			facility.location.source !== entry.locationSource ||
			Math.abs(lon - entry.position[0]) > 1e-6 ||
			Math.abs(lat - entry.position[1]) > 1e-6
		) {
			continue;
		}
		facility.location = {
			position: entry.correction.position,
			precision: entry.correction.precision,
			source: entry.correction.source,
			accessed: entry.correction.accessed
		};
		corrected++;
	}
	return corrected;
}
