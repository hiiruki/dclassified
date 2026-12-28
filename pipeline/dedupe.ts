import { PRECISIONS } from '../src/lib/data/schema.ts';
import { areaM2, contains, distance, distanceToShape, nearBbox } from './geo.ts';
import {
	compareNames,
	compareOperators,
	fitsCampus,
	type Identity,
	operatorKeys
} from './identity.ts';
import { type Evidence, matchListed } from './listed.ts';
import type { Draft, SourceRecord } from './normalize.ts';

/** A point with the same name and operator this close to one site is that site. */
export const MERGE_WITHIN_M = 100;
/** A point of the same operator this close is suspicious even when the names do not decide. */
export const SUSPECT_WITHIN_M = 50;

export interface Review {
	a: string;
	b: string;
	distanceM: number;
	reason: string;
}

export interface Deduped {
	sites: Draft[];
	reviews: Review[];
	/** Listed sites found among the mapped ones, by what gave them away. */
	matched: Record<Evidence, number>;
	/** Records that became part of another record. */
	merged: number;
	/** Areas represented by the sites mapped inside them. */
	campuses: string[];
}

interface Cluster {
	members: SourceRecord[];
	/** Operator of the campus around the site, for a building that names none. */
	campus: Pick<Draft, 'operator' | 'operatorQid'> | null;
}

const refOf = (record: SourceRecord) => record.draft.refs[0] as string;
const isCurated = (draft: Draft) => draft.refs[0]?.startsWith('curated:') ?? false;
const saysSomething = ({ labels, operatorKeys }: Identity) =>
	labels.length + operatorKeys.length > 0;

/** By source and type, then by number, so the order never depends on what a server returns. */
export function compareRefs(a: string, b: string): number {
	const split = (ref: string) => /^(.*?)(\d*)$/.exec(ref) as unknown as [string, string, string];
	const [, headA, numberA] = split(a);
	const [, headB, numberB] = split(b);
	return headA < headB ? -1 : headA > headB ? 1 : Number(numberA) - Number(numberB);
}

function metersBetween(a: SourceRecord, b: SourceRecord): number {
	if (a.shape && !b.shape) return distanceToShape(a.shape, b.draft.location.position);
	if (b.shape && !a.shape) return distanceToShape(b.shape, a.draft.location.position);
	return distance(a.draft.location.position, b.draft.location.position);
}

function identityOf({ members }: Cluster): Identity {
	return {
		labels: members.flatMap(({ labels }) => labels),
		operatorKeys: members.flatMap(({ operatorKeys }) => operatorKeys)
	};
}

const statusesOf = (members: SourceRecord[]) =>
	new Set(members.flatMap(({ draft }) => draft.status.map(({ value }) => value)));

/** Withheld records are matched like any other. Only a withheld campus gives no operator to its sites. */
export function dedupe(records: SourceRecord[], withheld = new Set<string>()): Deduped {
	const sorted = records.toSorted((a, b) => compareRefs(refOf(a), refOf(b)));
	const clusterOf = new Map<SourceRecord, Cluster>();
	for (const record of sorted) clusterOf.set(record, { members: [record], campus: null });
	const at = (record: SourceRecord) => clusterOf.get(record) as Cluster;

	// Mapped records settle among themselves first. What operators list comes in step 5: a point
	// from an address is too coarse to decide what an outline contains.
	const sites = sorted.filter(({ draft }) => !isCurated(draft));
	const areas = new Map(sites.map((record) => [record, record.shape ? areaM2(record.shape) : 0]));
	const area = (record: SourceRecord) => areas.get(record) as number;
	// Two equal outlines still need an inner and an outer one.
	const shapes = sites
		.filter(({ shape }) => shape)
		.toSorted(
			(a, b) =>
				area(a) - area(b) ||
				Number(a.isBuilding) - Number(b.isBuilding) ||
				compareRefs(refOf(a), refOf(b))
		);
	const sizeRank = new Map(shapes.map((record, i) => [record, i]));
	const rank = (record: SourceRecord) => sizeRank.get(record) ?? -1;

	const reviews = new Map<string, Review>();
	const campuses: string[] = [];
	let merged = 0;

	const merge = (into: Cluster, from: Cluster) => {
		into.members.push(...from.members);
		for (const member of from.members) clusterOf.set(member, into);
		merged += from.members.length;
	};
	/** Both sides say something about themselves, but not enough to tell whether they agree. */
	const isUndecided = (a: Identity, b: Identity) =>
		saysSomething(a) &&
		saysSomething(b) &&
		compareOperators(a, b) === 'unknown' &&
		compareNames(a, b) !== 'same';
	const review = (one: SourceRecord, other: SourceRecord, reason: string) => {
		const [a, b] = [refOf(one), refOf(other)].sort(compareRefs) as [string, string];
		const distanceM = Math.round(metersBetween(one, other));
		reviews.set(`${a} ${b}`, { a, b, distanceM, reason });
	};
	/** Everything mapped inside, smaller shapes and points alike, one record per cluster. */
	const inside = (container: SourceRecord) => {
		const own = at(container);
		const found = new Map<Cluster, SourceRecord>();
		for (const record of sites) {
			if (at(record) === own || rank(record) >= rank(container)) continue;
			if (!container.shape || !contains(container.shape, record.draft.location.position)) continue;
			if (!found.has(at(record))) found.set(at(record), record);
		}
		return [...found];
	};

	/** Joins each point to the one record of the same site next to it. */
	const joinNearby = (others: SourceRecord[]) => {
		for (const point of points) {
			if (at(point).members.some(({ shape }) => shape)) continue;
			const { position } = point.draft.location;
			const matches = new Map<Cluster, SourceRecord>();
			for (const other of others) {
				if (at(other) === at(point)) continue;
				const { shape, draft } = other;
				const bbox = shape?.bbox ?? [...draft.location.position, ...draft.location.position];
				if (!nearBbox(bbox, position, MERGE_WITHIN_M)) continue;
				// What is mapped inside an outline is decided by the outline.
				if (shape && contains(shape, position)) continue;
				const meters = metersBetween(point, other);
				if (meters > MERGE_WITHIN_M) continue;
				const operators = compareOperators(point, other);
				const names = compareNames(point, other);
				if (names === 'same' && operators !== 'different') {
					matches.set(at(other), other);
				} else if (names === 'same') {
					review(point, other, 'same name nearby, different operator');
				} else if (
					operators === 'same' &&
					(names === 'similar' || (names === 'unknown' && meters <= SUSPECT_WITHIN_M))
				) {
					review(point, other, 'same operator nearby, names do not decide');
				}
			}
			const [only] = matches;
			if (only && matches.size === 1) {
				merge(only[0], at(point));
			} else {
				for (const other of matches.values()) {
					review(point, other, 'same name as several records nearby');
				}
			}
		}
	};

	// 1. Points that repeat each other.
	const points = sites.filter(({ shape }) => !shape);
	joinNearby(points);

	// 2. Points and smaller outlines, such as building parts, inside a building.
	for (const building of shapes.filter((record) => record.isBuilding)) {
		const contents = inside(building);
		const described = contents.filter(([cluster]) => saysSomething(identityOf(cluster)));
		const isAmbiguous = !saysSomething(identityOf(at(building))) && described.length > 1;
		for (const [cluster, record] of contents) {
			const identities = [identityOf(at(building)), identityOf(cluster)] as const;
			const operators = compareOperators(...identities);
			const names = compareNames(...identities);
			if (operators === 'different') {
				review(building, record, 'inside the building, different operator');
			} else if (names === 'different') {
				review(building, record, 'inside the building, different name');
			} else if (isUndecided(...identities)) {
				review(building, record, 'inside the building, names and operators do not decide');
			} else if (isAmbiguous && saysSomething(identities[1])) {
				review(building, record, 'one of several records inside the building');
			} else {
				merge(at(building), cluster);
			}
		}
	}

	// 3. Points next to an outline. Two outlines are never merged by distance: separate buildings
	// are separate sites.
	joinNearby(shapes);

	// 4. Areas, smallest first, so a nested area is settled before the one around it.
	const dropped = new Set<Cluster>();
	for (const campus of shapes.filter((record) => !record.isBuilding)) {
		const own = at(campus);
		const contents = inside(campus).filter(([cluster]) => !dropped.has(cluster));
		const verdicts = contents.map(([cluster, record]) => {
			const identities = [identityOf(own), identityOf(cluster)] as const;
			return { cluster, record, operators: compareOperators(...identities), identities };
		});
		const [first] = verdicts;
		if (!first) continue;
		if (verdicts.every(({ operators }) => operators === 'different')) {
			for (const { record } of verdicts) {
				review(campus, record, 'inside the area, different operator');
			}
		} else if (verdicts.length > 1) {
			dropped.add(own);
			campuses.push(refOf(campus));
			const { operator, operatorQid } = campus.draft;
			if (operator.length === 0 || own.members.some((record) => withheld.has(refOf(record)))) {
				continue;
			}
			for (const { cluster, identities } of verdicts) {
				const names = cluster.members.flatMap(({ draft }) => draft.name.map(({ value }) => value));
				if (fitsCampus(names, identities[0])) cluster.campus ??= { operator, operatorQid };
			}
		} else if (isUndecided(...first.identities)) {
			review(campus, first.record, 'inside the area, names and operators do not decide');
		} else if (compareNames(...first.identities) === 'different') {
			review(campus, first.record, 'inside the area, different name');
		} else if (statusesOf([...own.members, ...first.cluster.members]).size > 1) {
			review(campus, first.record, 'inside the area, different status');
		} else {
			merge(first.cluster, own);
		}
	}

	// 5. Sites operators list, each against the mapped sites settled above.
	const targets = [...new Set(sites.map(at))].map((cluster) => {
		const { labels, operatorKeys: own } = identityOf(cluster);
		const { operator = [], operatorQid } = cluster.campus ?? {};
		const inherited =
			own.length > 0
				? []
				: operatorKeys(
						operator.map(({ value }) => value),
						operatorQid
					);
		return {
			records: [...cluster.members],
			identity: { labels, operatorKeys: [...own, ...inherited] },
			isCampus: dropped.has(cluster)
		};
	});
	const listed = sorted.filter(
		({ draft }) =>
			isCurated(draft) && draft.kind === 'site' && draft.location.precision !== 'country'
	);
	const found = matchListed(listed, targets);
	const matched = { code: 0, street: 0, place: 0, only: 0 };
	for (const [record, { target, evidence }] of found.matches) {
		matched[evidence]++;
		merge(at(target.records[0] as SourceRecord), at(record));
	}
	for (const record of found.campuses) {
		dropped.add(at(record));
		campuses.push(refOf(record));
	}
	for (const { listed: one, record, reason } of found.reviews) review(one, record, reason);

	const published = [...new Set(clusterOf.values())].filter((cluster) => !dropped.has(cluster));
	const publishedRefs = new Set(published.flatMap(({ members }) => members.map(refOf)));
	return {
		sites: published
			.map((cluster) => combine(cluster, area))
			.sort((a, b) => compareRefs(a.refs[0] as string, b.refs[0] as string)),
		reviews: [...reviews.values()]
			.filter(({ a, b }) => publishedRefs.has(a) && publishedRefs.has(b))
			.sort((x, y) => compareRefs(x.a, y.a) || compareRefs(x.b, y.b)),
		matched,
		merged,
		campuses: campuses.sort(compareRefs)
	};
}

/** Keeps each distinct value once, from the first source that gives it. */
export function distinct<T extends { value: unknown }>(claims: T[]): T[] {
	const seen = new Set<unknown>();
	return claims.filter(({ value }) => !seen.has(value) && seen.add(value));
}

function combine({ members, campus }: Cluster, area: (record: SourceRecord) => number): Draft {
	// The most precise record gives the position, and an outline beats a point.
	const byPosition = members
		.toSorted(
			(a, b) =>
				PRECISIONS.indexOf(a.draft.location.precision) -
					PRECISIONS.indexOf(b.draft.location.precision) ||
				Number(b.shape !== null) - Number(a.shape !== null) ||
				Number(isCurated(a.draft)) - Number(isCurated(b.draft)) ||
				(b.shape && a.shape ? area(b) - area(a) : 0) ||
				compareRefs(refOf(a), refOf(b))
		)
		.map(({ draft }) => draft);
	// The operator's own publication first, then OpenStreetMap; the most recent first within one.
	const byTrust = byPosition.toSorted(
		(a, b) =>
			Number(isCurated(b)) - Number(isCurated(a)) ||
			(a.checked < b.checked ? 1 : a.checked > b.checked ? -1 : 0)
	);
	const primary = byPosition[0] as Draft;
	const operator = distinct(byTrust.flatMap((draft) => draft.operator));
	// Records of different operators are never merged, so an item of one is the item of all.
	const operatorSource = byTrust.find((draft) => draft.operatorQid);
	const inherits = operator.length === 0 && !operatorSource && campus;

	// A mapped building can stand for several listed sites. Then only its own name fits it, and the
	// capacity of one of them is not that of the building.
	const isShared = members.filter(({ draft }) => isCurated(draft)).length > 1;

	return {
		kind: primary.kind,
		name: distinct((isShared ? byPosition : byTrust).flatMap((draft) => draft.name)),
		operator: inherits ? campus.operator : operator,
		operatorQid: inherits ? campus.operatorQid : (operatorSource?.operatorQid ?? null),
		address: distinct(byTrust.flatMap((draft) => draft.address)),
		city: distinct(byTrust.flatMap((draft) => draft.city)),
		country: primary.country,
		status: distinct(byTrust.flatMap((draft) => draft.status)),
		capacityMw: isShared ? [] : distinct(byTrust.flatMap((draft) => draft.capacityMw)),
		website: distinct(byTrust.flatMap((draft) => draft.website)),
		location: primary.location,
		footprint: primary.footprint,
		refs: byPosition.flatMap(({ refs }) => refs),
		checked: byTrust
			.map(({ checked }) => checked)
			.sort()
			.at(-1) as string,
		removed: null
	};
}
