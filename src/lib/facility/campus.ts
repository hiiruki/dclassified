import type { Facility, Precision, Status } from '#lib/data/schema.ts';
import { count } from '#lib/hud/count.ts';
import { addressKey, distanceMeters } from './nearby.ts';
import { facilityPages } from './records.ts';

export interface CampusSite {
	id: number;
	slug: string;
	name: string | null;
	operator: string | null;
	status: Status;
	precision: Precision;
	capacityMw: number | null;
	removed: string | null;
}

export interface CampusPage {
	/** Lowest permanent site ID in the group, also the slug number. */
	id: number;
	slug: string;
	address: string | null;
	city: string | null;
	country: string;
	/** Every record in the group, active first. */
	sites: CampusSite[];
	active: number;
	removedCount: number;
	operators: string[];
	capacityMw: number;
	capacitySites: number;
}

const SAME_BUILDING_M = 30;
const SAME_ADDRESS_M = 1_500;
const CELL = 0.0005;

const mostCommon = (values: string[]): string | null => {
	const counts = new Map<string, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return (
		[...counts].toSorted(
			([a, countA], [b, countB]) => countB - countA || (a < b ? -1 : 1)
		)[0]?.[0] ?? null
	);
};

function group(facilities: Facility[]): Facility[][] {
	const exact = facilities.filter((facility) => {
		const precision = facility.location.precision;
		return precision === 'building' || precision === 'address';
	});
	const parent = new Map<number, number>(exact.map((facility) => [facility.id, facility.id]));
	const find = (id: number) => {
		let root = id;
		while (parent.get(root) !== root) root = parent.get(root) as number;
		let next = id;
		while (parent.get(next) !== root) {
			const step = parent.get(next) as number;
			parent.set(next, root);
			next = step;
		}
		return root;
	};
	const union = (a: number, b: number) => {
		const [rootA, rootB] = [find(a), find(b)];
		if (rootA !== rootB) parent.set(rootB, rootA);
	};

	// Same building: points closer than 30 m, found with small country-local grid cells.
	const grid = new Map<string, Facility[]>();
	for (const facility of exact) {
		const { country, location } = facility;
		const [lon, lat] = location.position;
		const [cx, cy] = [Math.floor(lon / CELL), Math.floor(lat / CELL)];
		for (let dx = -1; dx <= 1; dx++) {
			for (let dy = -1; dy <= 1; dy++) {
				for (const other of grid.get(`${country}:${cx + dx},${cy + dy}`) ?? []) {
					if (distanceMeters(location.position, other.location.position) <= SAME_BUILDING_M) {
						union(facility.id, other.id);
					}
				}
			}
		}
		const key = `${country}:${cx},${cy}`;
		const cell = grid.get(key);
		if (cell) cell.push(facility);
		else grid.set(key, [facility]);
	}

	// Same exact address within 1.5 km, as the nearby relation already defines it.
	const byAddress = new Map<string, Facility[]>();
	for (const facility of exact) {
		const address = addressKey(facility);
		if (!address) continue;
		const key = `${facility.country}:${address}`;
		const list = byAddress.get(key);
		if (list) list.push(facility);
		else byAddress.set(key, [facility]);
	}
	for (const list of byAddress.values()) {
		const sorted = list.toSorted((a, b) => a.location.position[1] - b.location.position[1]);
		for (let i = 0; i < sorted.length; i++) {
			const one = sorted[i];
			if (!one) continue;
			for (let j = i + 1; j < sorted.length; j++) {
				const other = sorted[j];
				if (!other) continue;
				if (other.location.position[1] - one.location.position[1] > 0.02) break;
				if (distanceMeters(one.location.position, other.location.position) <= SAME_ADDRESS_M) {
					union(one.id, other.id);
				}
			}
		}
	}

	const groups = new Map<number, Facility[]>();
	for (const facility of exact) {
		const root = find(facility.id);
		const list = groups.get(root);
		if (list) list.push(facility);
		else groups.set(root, [facility]);
	}
	return [...groups.values()].filter((group) => group.length >= 2);
}

function toPage(facilities: Facility[]): CampusPage {
	const nodes = facilities.toSorted(
		(a, b) => Number(a.removed !== null) - Number(b.removed !== null) || a.id - b.id
	);
	const active = nodes.filter((facility) => facility.removed === null);
	const shown = active.length > 0 ? active : nodes;
	const id = Math.min(...nodes.map((facility) => facility.id));
	const address = mostCommon(shown.flatMap((facility) => facility.address[0]?.value ?? []));
	const city = mostCommon(shown.flatMap((facility) => facility.city[0]?.value ?? []));
	const country = shown[0]?.country ?? nodes[0]?.country ?? '';
	const operators = [
		...new Set(active.flatMap((facility) => facility.operator[0]?.value ?? []))
	].sort((a, b) => a.localeCompare(b));
	let capacityMw = 0;
	let capacitySites = 0;
	for (const facility of active) {
		const capacity = facility.capacityMw?.[0]?.value;
		if (capacity !== undefined) {
			capacityMw += capacity;
			capacitySites++;
		}
	}
	return {
		id,
		slug: `campus-${id}`,
		address,
		city,
		country,
		sites: nodes.map((facility) => ({
			id: facility.id,
			slug: facility.slug,
			name: facility.name[0]?.value ?? null,
			operator: facility.operator[0]?.value ?? null,
			status: facility.status[0]?.value ?? 'operating',
			precision: facility.location.precision,
			capacityMw: facility.capacityMw?.[0]?.value ?? null,
			removed: facility.removed
		})),
		active: active.length,
		removedCount: nodes.length - active.length,
		operators,
		capacityMw,
		capacitySites
	};
}

/** Same-building and exact-address groups, for records the caller already loaded. */
export const campusGroups = (facilities: Facility[]): CampusPage[] =>
	group(facilities)
		.map(toPage)
		.filter((campus) => campus.active >= 2);

async function read() {
	const pages = await facilityPages();
	const facilities = [...pages.values()].flatMap(({ facility }) => (facility ? [facility] : []));
	const pagesBySlug = new Map<string, CampusPage>();
	const pageBySite = new Map<number, CampusPage>();
	for (const campus of campusGroups(facilities)) {
		pagesBySlug.set(campus.slug, campus);
		for (const site of campus.sites) pageBySite.set(site.id, campus);
	}
	return { pages: pagesBySlug, bySite: pageBySite };
}

let cached: ReturnType<typeof read> | undefined;

/** Build time only, like the pages themselves. Slugs use the lowest permanent site ID in the group. */
const campusIndex = (): ReturnType<typeof read> => {
	cached ??= read();
	return cached;
};

export const campusPages = async (): Promise<Map<string, CampusPage>> =>
	(await campusIndex()).pages;

export const campusBySite = async (): Promise<Map<number, CampusPage>> =>
	(await campusIndex()).bySite;

export const campusHeading = (campus: CampusPage): string =>
	campus.address
		? `Sites at ${campus.address}`
		: campus.city
			? `Sites in one building in ${campus.city}`
			: 'Sites in one building';

export const campusSummary = (campus: CampusPage): string => {
	const sites = `${count(campus.active)} active ${campus.active === 1 ? 'site' : 'sites'}`;
	const capacity =
		campus.capacitySites > 0
			? `${count(Number(campus.capacityMw.toFixed(1)))} MW published capacity`
			: 'no published capacity';
	return `${sites}, ${capacity}`;
};
