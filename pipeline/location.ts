import type { Facility, LocationCheckFile } from '../src/lib/data/schema.ts';
import { distance, type LonLat } from './geo.ts';
import type { SourceRecord } from './normalize.ts';

const isSame = (a: LonLat, b: LonLat) =>
	Math.abs(a[0] - b[0]) <= 1e-6 && Math.abs(a[1] - b[1]) <= 1e-6;

/** Two directories this close to each other mean the same building. */
const AGREE_M = 300;
/** And they outvote a third one that is this far away. */
const OUTVOTED_M = 1000;

/**
 * Moves a site from the position of one directory to the one that two others agree on, unless a
 * geocoder found the address right where the site is now.
 */
export function outvotePositions(
	active: Facility[],
	listings: SourceRecord[],
	file: LocationCheckFile | null
): number {
	const byRef = new Map(
		listings.flatMap((listing) => listing.draft.refs.map((ref) => [ref, listing]))
	);
	const confirmed = new Map(
		file?.entries
			.filter(({ verdict }) => verdict === 'confirmed')
			.map(({ id, position }) => [id, position])
	);
	let moved = 0;
	for (const facility of active) {
		const here = facility.location.position;
		const placed = facility.refs.flatMap((ref) => {
			const location = byRef.get(ref)?.draft.location;
			return location?.precision === 'address' ? [{ directory: ref.split(':')[0], location }] : [];
		});
		const isListed = placed.some(({ location }) => location.source === facility.location.source);
		const checked = confirmed.get(facility.id);
		if (!isListed || (checked && isSame(checked, here))) continue;
		const away = placed.filter(({ location }) => distance(location.position, here) > OUTVOTED_M);
		const agreed = away.find((one) =>
			away.some(
				(other) =>
					other.directory !== one.directory &&
					distance(other.location.position, one.location.position) <= AGREE_M
			)
		);
		if (!agreed) continue;
		facility.location = agreed.location;
		moved++;
	}
	return moved;
}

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
		if (
			facility.location.precision !== entry.precision ||
			facility.location.source !== entry.locationSource ||
			!isSame(facility.location.position, entry.position)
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
