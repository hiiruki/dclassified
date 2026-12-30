import type { Facility } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';

export type Relation = 'same building' | 'same address' | 'nearby';

export interface Neighbor {
	facility: Facility;
	meters: number;
	relation: Relation;
}

const RADIUS = 500;
const SAME_ADDRESS_M = 1500;
const SAME_BUILDING_M = 30;
const CELL = 0.02;

/** Metres between two [lon, lat] points. */
export function distanceMeters(a: [number, number], b: [number, number]): number {
	const [lon1, lat1] = [(a[0] * Math.PI) / 180, (a[1] * Math.PI) / 180];
	const [lon2, lat2] = [(b[0] * Math.PI) / 180, (b[1] * Math.PI) / 180];
	const dLat = lat2 - lat1;
	const dLon = lon2 - lon1;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
	return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const addressKey = (facility: Facility) =>
	facility.address[0]?.value
		?.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim() ?? '';

export type SiteRelation = 'same point' | 'within 30 m' | 'nearby';

export interface SiteNeighbor {
	site: Site;
	meters: number;
	relation: SiteRelation;
}

/** A point on the map and how far it lies from a location, in metres. */
export interface NearLocation {
	site: Site;
	meters: number;
}

/** Closest published points to the visitor's position. Order is straight-line distance. */
export function nearbySitesFrom(
	sites: Site[],
	origin: [number, number],
	limit = 8
): NearLocation[] {
	return sites
		.map((site) => ({ site, meters: distanceMeters(origin, site.position) }))
		.sort((a, b) => a.meters - b.meters || a.site.id - b.site.id)
		.slice(0, limit);
}

/** Metres under one kilometre, then kilometres with one decimal below ten. */
export function formatMeters(meters: number): string {
	if (meters < 1000) return `${Math.round(meters)} m`;
	const km = meters / 1000;
	return `${new Intl.NumberFormat('en', { maximumFractionDigits: km < 10 ? 1 : 0 }).format(km)} km`;
}

/** Active exact sites near a site, from the map index alone. Vague points are never drawn as nearby. */
export function nearbySites(sites: Site[], target: Site, limit = 8): SiteNeighbor[] {
	if (target.precision !== 'building' && target.precision !== 'address') return [];
	const [lon, lat] = target.position;
	// 500 m box; the exact distance decides.
	const spanLat = 0.006;
	const spanLon = 0.006 / Math.max(0.2, Math.cos((lat * Math.PI) / 180));
	const found: SiteNeighbor[] = [];
	for (const site of sites) {
		if (site.id === target.id) continue;
		if (site.precision !== 'building' && site.precision !== 'address') continue;
		const [otherLon, otherLat] = site.position;
		if (Math.abs(otherLat - lat) > spanLat || Math.abs(otherLon - lon) > spanLon) continue;
		const meters = distanceMeters(target.position, site.position);
		if (meters > RADIUS) continue;
		found.push({
			site,
			meters,
			relation: meters < 1 ? 'same point' : meters <= SAME_BUILDING_M ? 'within 30 m' : 'nearby'
		});
	}
	const order: Record<SiteRelation, number> = { 'same point': 0, 'within 30 m': 1, nearby: 2 };
	return found
		.sort(
			(a, b) =>
				order[a.relation] - order[b.relation] || a.meters - b.meters || a.site.id - b.site.id
		)
		.slice(0, limit);
}

/** Active sites near each other: at one address, one building, or within 500 m. */
export function nearbyMap(facilities: Facility[]): Map<number, Neighbor[]> {
	const byId = new Map<number, Neighbor[]>();
	const active = facilities.filter(({ removed }) => removed === null);
	const grid = new Map<string, Facility[]>();
	const keyOf = ([lon, lat]: [number, number]) =>
		`${Math.floor(lon / CELL)},${Math.floor(lat / CELL)}`;
	for (const facility of active) {
		if (facility.location.precision === 'country' || facility.location.precision === 'city')
			continue;
		const key = `${facility.country}:${keyOf(facility.location.position)}`;
		const list = grid.get(key);
		if (list) list.push(facility);
		else grid.set(key, [facility]);
	}
	for (const facility of active) {
		if (facility.location.precision === 'country' || facility.location.precision === 'city')
			continue;
		const [lon, lat] = facility.location.position;
		const [cx, cy] = [Math.floor(lon / CELL), Math.floor(lat / CELL)];
		const ownAddress = addressKey(facility);
		const found: Neighbor[] = [];
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				for (const other of grid.get(`${facility.country}:${cx + dx},${cy + dy}`) ?? []) {
					if (other.id === facility.id) continue;
					const meters = distanceMeters(facility.location.position, other.location.position);
					const sameAddress = ownAddress !== '' && addressKey(other) === ownAddress;
					if (!sameAddress && meters > RADIUS) continue;
					if (sameAddress && meters > SAME_ADDRESS_M) continue;
					const relation: Relation =
						meters <= SAME_BUILDING_M ? 'same building' : sameAddress ? 'same address' : 'nearby';
					found.push({ facility: other, meters, relation });
				}
			}
		}
		found.sort(
			(a, b) =>
				(a.relation === b.relation
					? 0
					: a.relation === 'same building'
						? -1
						: b.relation === 'same building'
							? 1
							: a.relation === 'same address'
								? -1
								: 1) ||
				a.meters - b.meters ||
				a.facility.id - b.facility.id
		);
		if (found.length > 0) byId.set(facility.id, found.slice(0, 8));
	}
	return byId;
}
