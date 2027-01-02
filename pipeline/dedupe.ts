import { PRECISIONS } from '../src/lib/data/schema.ts';
import { areaM2, contains, distance, distanceToShape, nearBbox } from './geo.ts';
import {
	compareCodes,
	compareNames,
	compareOperators,
	coreWords,
	designators,
	fitsCampus,
	type Identity,
	isCodeOf,
	operatorKeys,
	siteCodes,
	words
} from './identity.ts';
import {
	ADDRESS_WITHIN_M,
	BESIDE_M,
	CITY_WITHIN_M,
	CODE_WITHIN_CITY_M,
	CODE_WITHIN_M,
	type Evidence,
	type ListedMatches,
	matchListed
} from './listed.ts';
import type { Draft, SourceRecord } from './normalize.ts';
import { isAtAddress } from './street.ts';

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
const isMapped = (draft: Draft) => draft.refs[0]?.startsWith('osm:') ?? false;
const isCurated = (draft: Draft) => draft.refs[0]?.startsWith('curated:') ?? false;
const isListed = (draft: Draft) => !isMapped(draft);
const saysSomething = ({ labels, operatorKeys }: Identity) =>
	labels.length + operatorKeys.length > 0;

/** Whose position is used for a site found in several records. OpenStreetMap is measured. */
const POSITION_RANK: Record<string, number> = {
	osm: 0,
	curated: 1,
	peeringdb: 2,
	datacentreinfo: 3,
	datacentermap: 4,
	baxtel: 5
};
/** Whose words are displayed. The operator's own first, then the map, then directories. */
const TRUST_RANK: Record<string, number> = {
	curated: 0,
	osm: 1,
	peeringdb: 2,
	datacentreinfo: 3,
	datacentermap: 4,
	baxtel: 5
};
const sourceOf = (draft: Draft) => draft.refs[0]?.split(':')[0] ?? '';
const positionRank = (draft: Draft) => POSITION_RANK[sourceOf(draft)] ?? 6;
const trustRank = (draft: Draft) => TRUST_RANK[sourceOf(draft)] ?? 6;

/** How far apart two listings of one site may be put by their sources. */
const LISTING_WITHIN_M = 300;
const LISTING_SIMILAR_M = 150;

/** Whether both names count the building, and give it the same number or letter. */
function sameDesignators(a: Set<string>, b: Set<string>): boolean {
	return a.size > 0 && a.size === b.size && [...a].every((word) => b.has(word));
}

/** Whether one name counts the building and the other repeats all of that: `DC5` and `DC5 / PAR5`. */
function includesDesignators(a: Set<string>, b: Set<string>): boolean {
	const [few, many] = a.size <= b.size ? [a, b] : [b, a];
	return few.size > 0 && [...few].every((word) => sharesCode([word], [...many]));
}

/** Two listings further apart than this are two buildings when their names count them. */
const BUILDING_APART_M = 50;

/**
 * Whether one source lists two sites here. A source names a site once, so a second listing is
 * another site, unless it has the same name or street address.
 */
function areListedApart(a: SourceRecord, b: SourceRecord): boolean {
	if (a === b || sourceOf(a.draft) !== sourceOf(b.draft)) return false;
	if (isCurated(a.draft)) return true;
	const [x, y] = [designators(a.labels), designators(b.labels)];
	const isCounted = [...x].some((word) => !y.has(word)) && [...y].some((word) => !x.has(word));
	const meters = distance(a.draft.location.position, b.draft.location.position);
	if (isCounted && meters > BUILDING_APART_M) return true;
	const key = ({ labels }: SourceRecord) =>
		labels.map((label) => coreWords(label).sort().join(' ')).join('|');
	return key(a) !== key(b) && !sameAddress(a, b);
}

/** Whether two listings, from directories or from operators, describe the same site. */
export function sameListing(a: SourceRecord, b: SourceRecord): boolean {
	const { draft: da } = a;
	const { draft: db } = b;
	if (areListedApart(a, b)) return false;
	const operators = compareOperators(a, b);
	if (operators === 'different') return false;
	const meters = distance(da.location.position, db.location.position);
	const vague = (record: SourceRecord) => record.draft.location.precision === 'city';
	// `Telehouse FRA Bldg-C` is `Telehouse Frankfurt (Building C)`.
	if (
		operators === 'same' &&
		meters <= LISTING_WITHIN_M &&
		!vague(a) &&
		!vague(b) &&
		sameDesignators(designators(a.labels), designators(b.labels))
	) {
		return true;
	}
	const codes = compareCodes(a, b);
	// One directory writes a code its own way: `PHX01` and `EDCPHX01` name the same site. The extra
	// part must be letters, so `SV1` and `SV10` stay two sites.
	const linked = sharesCode(siteCodes(a.labels), siteCodes(b.labels));
	if (codes === 'conflict' && !linked) return false;
	// Codes name the airport: every operator in Dallas has a `DFW1`.
	if ((codes === 'same' || linked) && (operators === 'same' || meters <= ADDRESS_WITHIN_M)) {
		return meters <= (vague(a) || vague(b) ? CODE_WITHIN_CITY_M : CODE_WITHIN_M);
	}
	const names = compareNames(a, b);
	const sameName = operators === 'same' && names === 'same';
	if (vague(a) || vague(b)) {
		return sameName && meters <= CITY_WITHIN_M;
	}
	if (sameName && meters <= LISTING_WITHIN_M) return true;
	if (operators === 'same' && names === 'similar' && meters <= LISTING_SIMILAR_M) return true;
	if (meters > ADDRESS_WITHIN_M) return false;
	const atAddress = isAtAddress(da.address, b.street) || isAtAddress(db.address, a.street);
	if (atAddress && operators === 'same') return true;
	return operators === 'same' && names !== 'different' && meters <= BESIDE_M;
}

/** Whether one list of codes contains the other, with only letters on one side: `EDCPHX1` and `PHX1`. */
export function sharesCode(a: string[], b: string[]): boolean {
	return a.some((x) => b.some((y) => x === y || isCodeOf(x, y) || isCodeOf(y, x)));
}

/** Groups listings that name one site. `linked` holds refs a person found to be one site. */
function groupListings(listed: SourceRecord[], linked: string[][]): SourceRecord[][] {
	const byCountry = Map.groupBy(listed, ({ draft }) => draft.country);
	const groups: SourceRecord[][] = [];
	for (const records of byCountry.values()) {
		const parent = new Map<SourceRecord, SourceRecord>();
		const find = (record: SourceRecord): SourceRecord => {
			let root = record;
			while (parent.get(root) !== root) root = parent.get(root) as SourceRecord;
			let next = record;
			while (parent.get(next) !== root) {
				const step = parent.get(next) as SourceRecord;
				parent.set(next, root);
				next = step;
			}
			return root;
		};
		const unite = (a: SourceRecord, b: SourceRecord) => {
			const [rootA, rootB] = [find(a), find(b)];
			if (rootA === rootB) return;
			const [into, from] = [groupOf.get(rootA), groupOf.get(rootB)] as [
				SourceRecord[],
				SourceRecord[]
			];
			if (into.some((x) => from.some((y) => areListedApart(x, y)))) return;
			parent.set(rootB, rootA);
			into.push(...from);
			groupOf.delete(rootB);
		};
		const groupOf = new Map(records.map((record) => [record, [record]]));
		for (const record of records) parent.set(record, record);
		const pairs: { a: SourceRecord; b: SourceRecord; meters: number }[] = [];
		const consider = (a: SourceRecord, b: SourceRecord) => {
			if (!sameListing(a, b)) return;
			const meters = distance(a.draft.location.position, b.draft.location.position);
			pairs.push({ a, b, meters });
		};
		// A grid of 0.05 degrees, checked with its neighbours, finds pairs a few kilometres apart.
		const SIZE = 0.05;
		const grid = new Map<string, SourceRecord[]>();
		for (const record of records) {
			const [lon, lat] = record.draft.location.position;
			const [cx, cy] = [Math.floor(lon / SIZE), Math.floor(lat / SIZE)];
			for (let dx = -2; dx <= 2; dx++) {
				for (let dy = -2; dy <= 2; dy++) {
					for (const other of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
						consider(record, other);
					}
				}
			}
			const key = `${cx},${cy}`;
			const own = grid.get(key);
			if (own) own.push(record);
			else grid.set(key, [record]);
		}
		// City-level records name no building and may lie kilometres from the site they name.
		const vague = records.filter(({ draft }) => draft.location.precision === 'city');
		for (const one of vague) {
			for (const other of records) {
				if (one !== other) consider(one, other);
			}
		}
		// The closest first: a listing of a whole campus joins the building next to it, and the other
		// buildings stay sites of their own.
		pairs.sort(
			(x, y) =>
				x.meters - y.meters ||
				compareRefs(refOf(x.a), refOf(y.a)) ||
				compareRefs(refOf(x.b), refOf(y.b))
		);
		const byRef = new Map(records.map((record) => [refOf(record), record]));
		for (const same of linked) {
			const [first, ...rest] = same.flatMap((ref) => byRef.get(ref) ?? []);
			for (const other of rest) unite(first as SourceRecord, other);
		}
		for (const { a, b } of pairs) unite(a, b);
		for (const members of groupOf.values()) {
			groups.push(members.sort((a, b) => compareRefs(refOf(a), refOf(b))));
		}
	}
	return groups;
}

/**
 * Adds what an operator lists itself, and nobody mapped, to the directory listings of that site. A
 * name that fits several groups is a campus and stays as it is.
 */
function joinOperatorLists(
	unmapped: SourceRecord[],
	groups: SourceRecord[][],
	review: (one: SourceRecord, other: SourceRecord, reason: string) => void
): void {
	const byCountry = Map.groupBy(groups, ([first]) => first?.draft.country);
	const claims = new Map<SourceRecord[], SourceRecord[]>();
	for (const record of unmapped) {
		const found = (byCountry.get(record.draft.country) ?? []).filter((group) =>
			group.some((member) =>
				record.same ? record.same.includes(refOf(member)) : sameListing(record, member)
			)
		);
		const exact = found.filter((group) =>
			group.some((one) => compareCodes(record, one) === 'same')
		);
		const fitting = exact.length > 0 ? exact : found;
		const isOne = fitting.every((group) =>
			fitting.every((other) => !group.some((x) => other.some((y) => areListedApart(x, y))))
		);
		if (fitting.length > 0 && isOne && (exact.length > 0 || found.length === 1)) {
			for (const group of fitting) claims.set(group, [...(claims.get(group) ?? []), record]);
		} else {
			for (const [first] of found) {
				if (first) review(record, first, 'one of several listings of this name');
			}
		}
	}
	const joinedBy = new Map<SourceRecord, SourceRecord[]>();
	for (const [group, records] of claims) {
		const [record, ...others] = records;
		if (!record || others.length > 0) continue;
		const first = joinedBy.get(record);
		if (first) {
			first.push(...group);
			group.length = 0;
		} else {
			group.push(record);
			joinedBy.set(record, group);
		}
	}
	for (let i = groups.length - 1; i >= 0; i--) if (groups[i]?.length === 0) groups.splice(i, 1);
}

/** One record that stands for a group of listings when they are compared with the mapped sites. */
function joinedListing(members: SourceRecord[]): SourceRecord {
	const [base] = members.toSorted(
		(a, b) =>
			PRECISIONS.indexOf(a.draft.location.precision) -
				PRECISIONS.indexOf(b.draft.location.precision) ||
			positionRank(a.draft) - positionRank(b.draft) ||
			compareRefs(refOf(a), refOf(b))
	);
	if (!base || members.length === 1) return base as SourceRecord;
	return {
		...base,
		labels: [...new Set(members.flatMap(({ labels }) => labels))],
		operatorKeys: [...new Set(members.flatMap(({ operatorKeys: keys }) => keys))],
		street: members.map(({ street }) => street).find((street) => street !== null) ?? null,
		draft: {
			...base.draft,
			name: members.flatMap(({ draft }) => draft.name),
			operator: members.flatMap(({ draft }) => draft.operator),
			address: members.flatMap(({ draft }) => draft.address),
			city: members.flatMap(({ draft }) => draft.city)
		}
	};
}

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

const ADDRESS_STOP = new Set(
	`road street st rd avenue ave drive dr lane ln way boulevard blvd place pl court ct north south east west`.split(
		' '
	)
);

interface AddressTokens {
	numbers: string[];
	streets: string[];
}

/** House number and street words from the first address segment; the city and postcode are ignored. */
function addressTokens(record: SourceRecord): AddressTokens[] {
	const out: AddressTokens[] = [];
	for (const claim of record.draft.address) {
		const parts = claim.value
			.replaceAll('ß', 'ss')
			.split(',')
			.map((part) => part.trim())
			.filter(Boolean);
		const first = parts[0];
		if (!first) continue;
		let segment = first;
		if (!(/\d/.test(segment) && /\p{L}/u.test(segment)) && parts[1]) segment += ` ${parts[1]}`;
		const tokens = words(segment);
		out.push({
			numbers: tokens.filter((token) => /^\d{1,4}[a-z]?$/.test(token)),
			streets: tokens.filter((token) => /\p{L}/u.test(token))
		});
	}
	return out;
}

function numbersOf(record: SourceRecord): string[] {
	return [...new Set(addressTokens(record).flatMap(({ numbers }) => numbers))];
}

function numberConflict(a: SourceRecord, b: SourceRecord): boolean {
	const [x, y] = [numbersOf(a), numbersOf(b)];
	return x.length > 0 && y.length > 0 && !x.some((number) => y.includes(number));
}

function sameAddress(a: SourceRecord, b: SourceRecord): boolean {
	return addressTokens(a).some((one) =>
		addressTokens(b).some((two) => {
			if (!one.numbers.some((number) => two.numbers.includes(number))) return false;
			const streets = new Set(one.streets.filter((token) => !ADDRESS_STOP.has(token)));
			return two.streets.some((token) => !ADDRESS_STOP.has(token) && streets.has(token));
		})
	);
}

function clusterLabels(cluster: Cluster): string[] {
	return cluster.members.flatMap(({ labels }) => labels);
}

function clusterNameKeys(cluster: Cluster): string[][] {
	return clusterLabels(cluster)
		.map((label) => [...new Set(coreWords(label))].sort())
		.filter((tokens) => tokens.length > 0);
}

function sameName(a: Cluster, b: Cluster): boolean {
	const one = new Set(clusterNameKeys(a).map((tokens) => tokens.join(' ')));
	return clusterNameKeys(b).some((tokens) => one.has(tokens.join(' ')));
}

function containedName(a: Cluster, b: Cluster): boolean {
	const one = clusterNameKeys(a);
	const two = clusterNameKeys(b);
	for (const x of one)
		for (const y of two) {
			const [small, large] = x.length <= y.length ? [x, y] : [y, x];
			if (small.every((token) => large.includes(token))) return true;
		}
	return false;
}

function clusterCodes(cluster: Cluster): Set<string> {
	return new Set(cluster.members.flatMap(({ labels }) => siteCodes(labels)));
}

function clusterOperatorWords(cluster: Cluster): Set<string> {
	return new Set(
		cluster.members
			.flatMap(({ operatorKeys }) => operatorKeys)
			.flatMap((key) => words(key))
			.filter((word) => word.length >= 4)
	);
}

function codeState(a: Set<string>, b: Set<string>): 'none' | 'same' | 'one' | 'conflict' {
	if (a.size === 0 && b.size === 0) return 'none';
	if (a.size > 0 && b.size > 0) {
		for (const x of a) for (const y of b) if (x === y || sharesCode([x], [y])) return 'same';
		return 'conflict';
	}
	return 'one';
}

/** Whether two mapped or listed sites describe one building, even when their sources disagree on the operator. */
function sameBuilding(a: Cluster, b: Cluster): boolean {
	if ([...a.members, ...b.members].some(({ draft }) => draft.kind !== 'site')) return false;
	// Curated lists already had their say in the matching steps above.
	if ([...a.members, ...b.members].some(({ draft }) => isCurated(draft))) return false;
	if (statusesOf([...a.members, ...b.members]).size > 1) return false;
	if (a.members.some((x) => b.members.some((y) => isListed(x.draft) && areListedApart(x, y)))) {
		return false;
	}
	// Also with a listing among the members: one that names the campus fits all of its buildings.
	const bothMapped = [a, b].every(({ members }) => members.some(({ draft }) => isMapped(draft)));
	const one = a.members[0] as SourceRecord;
	const two = b.members[0] as SourceRecord;
	const meters = distance(
		a.members.find((member) => member.draft.location.precision !== 'country')?.draft.location
			.position ?? one.draft.location.position,
		b.members.find((member) => member.draft.location.precision !== 'country')?.draft.location
			.position ?? two.draft.location.position
	);
	if (meters > LISTING_WITHIN_M) return false;
	const aRecord = one;
	const bRecord = two;
	if (numberConflict(aRecord, bRecord)) return false;
	if (
		!bothMapped &&
		meters <= BESIDE_M &&
		compareOperators(identityOf(a), identityOf(b)) === 'same' &&
		a.members.some((x) =>
			b.members.some((y) => includesDesignators(designators(x.labels), designators(y.labels)))
		)
	) {
		return true;
	}
	const codes = codeState(clusterCodes(a), clusterCodes(b));
	if (codes === 'conflict' || (codes === 'one' && meters > 8)) return false;
	const exact = sameName(a, b);
	const contains = containedName(a, b);
	const address = sameAddress(aRecord, bRecord);
	// Distinct mapped outlines stay apart unless name and street address are both identical.
	if (exact && (address || (!bothMapped && meters <= 80))) return true;
	if (address && meters <= 30) {
		const aWords = clusterOperatorWords(a);
		const bWords = clusterOperatorWords(b);
		if ([...aWords].some((word) => bWords.has(word))) return true;
	}
	if (bothMapped || !contains) return false;
	if (address && meters <= 80) return true;
	return meters <= 10;
}

/** Withheld records are matched like any other. Only a withheld campus gives no operator to its sites. */
export function dedupe(records: SourceRecord[], withheld = new Set<string>()): Deduped {
	const sorted = records.toSorted((a, b) => compareRefs(refOf(a), refOf(b)));
	const clusterOf = new Map<SourceRecord, Cluster>();
	for (const record of sorted) clusterOf.set(record, { members: [record], campus: null });
	const at = (record: SourceRecord) => clusterOf.get(record) as Cluster;

	// Mapped records settle among themselves first. What operators and directories list comes in
	// step 5: a point from an address is too coarse to decide what an outline contains.
	const sites = sorted.filter(({ draft }) => isMapped(draft));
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

	// 5. What operators and directories list is one site per group, then matched against the map.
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
	const matched = { code: 0, street: 0, place: 0, only: 0 };
	const apply = (found: ListedMatches, membersOf: Map<SourceRecord, SourceRecord[]>) => {
		for (const [record, { target, evidence }] of found.matches) {
			matched[evidence]++;
			const into = at(target.records[0] as SourceRecord);
			for (const member of membersOf.get(record) ?? [record]) merge(into, at(member));
		}
		for (const record of found.campuses) {
			for (const member of membersOf.get(record) ?? [record]) {
				dropped.add(at(member));
				campuses.push(refOf(member));
			}
		}
		for (const { listed: one, record, reason } of found.reviews) {
			review(membersOf.get(one)?.[0] ?? one, record, reason);
		}
	};
	const curated = sorted.filter(
		({ draft }) =>
			isCurated(draft) && draft.kind === 'site' && draft.location.precision !== 'country'
	);
	apply(matchListed(curated, targets), new Map(curated.map((record) => [record, [record]])));

	// 6. Directories: one site per group of listings, matched against the mapped sites too.
	const directory = sorted.filter(
		({ draft }) =>
			isListed(draft) &&
			!isCurated(draft) &&
			draft.kind === 'site' &&
			draft.location.precision !== 'country'
	);
	const groups = groupListings(
		directory,
		curated.flatMap(({ same }) => (same ? [same] : []))
	);
	joinOperatorLists(
		curated.filter((record) => at(record).members.length === 1),
		groups,
		review
	);
	const joined = groups.map(joinedListing);
	const membersOf = new Map(joined.map((record, i) => [record, groups[i] as SourceRecord[]]));
	/** Two directories in one building are one site unless their codes or names disagree. */
	const together = (a: SourceRecord, b: SourceRecord) =>
		!membersOf.get(a)?.some((x) => membersOf.get(b)?.some((y) => areListedApart(x, y))) &&
		compareCodes(a, b) !== 'conflict' &&
		compareNames(a, b) !== 'different' &&
		compareOperators(a, b) !== 'different';
	apply(matchListed(joined, targets, { together }), membersOf);
	// A group no mapped site took is still one site, not one per directory that listed it.
	for (const members of groups) {
		const [first, ...rest] = members;
		if (!first) continue;
		for (const member of rest) {
			const [into, from] = [at(first), at(member)];
			if (into === from || dropped.has(into) || dropped.has(from)) continue;
			merge(into, from);
		}
	}

	// 7. One building listed under several source records: a duplicate of the same name or a
	// shorter name at the same house number, even when two directories disagree on the operator.
	const buildingClusters = [...new Set(clusterOf.values())].filter(
		(cluster) => !dropped.has(cluster)
	);
	const parent = new Map<Cluster, Cluster>();
	const find = (cluster: Cluster): Cluster => {
		let root = cluster;
		while (parent.get(root) !== root) root = parent.get(root) as Cluster;
		let next = cluster;
		while (parent.get(next) !== root) {
			const step = parent.get(next) as Cluster;
			parent.set(next, root);
			next = step;
		}
		return root;
	};
	for (const cluster of buildingClusters) parent.set(cluster, cluster);
	const positionOf = (cluster: Cluster) =>
		cluster.members.toSorted(
			(a, b) =>
				PRECISIONS.indexOf(a.draft.location.precision) -
					PRECISIONS.indexOf(b.draft.location.precision) ||
				positionRank(a.draft) - positionRank(b.draft) ||
				compareRefs(refOf(a), refOf(b))
		)[0]?.draft.location.position ?? cluster.members[0]?.draft.location.position;
	const SIZE = 0.003;
	const grid = new Map<string, Cluster[]>();
	for (const cluster of buildingClusters) {
		const position = positionOf(cluster);
		if (!position) continue;
		const key = `${Math.floor(position[0] / SIZE)},${Math.floor(position[1] / SIZE)}`;
		const list = grid.get(key);
		if (list) list.push(cluster);
		else grid.set(key, [cluster]);
	}
	const candidates: { a: Cluster; b: Cluster; meters: number }[] = [];
	for (const [key, list] of grid) {
		const [cx, cy] = key.split(',').map(Number) as [number, number];
		const near: Cluster[] = [...list];
		for (let dx = -1; dx <= 1; dx++)
			for (let dy = -1; dy <= 1; dy++) {
				if (dx === 0 && dy === 0) continue;
				near.push(...(grid.get(`${cx + dx},${cy + dy}`) ?? []));
			}
		for (const a of list)
			for (const b of near) {
				if (a === b) continue;
				const [one, two] = [positionOf(a), positionOf(b)];
				if (!one || !two) continue;
				const meters = distance(one, two);
				if (meters <= LISTING_WITHIN_M) candidates.push({ a, b, meters });
			}
	}
	candidates.sort(
		(x, y) =>
			x.meters - y.meters ||
			compareRefs(refOf(x.a.members[0] as SourceRecord), refOf(y.a.members[0] as SourceRecord)) ||
			compareRefs(refOf(x.b.members[0] as SourceRecord), refOf(y.b.members[0] as SourceRecord))
	);
	for (const { a, b } of candidates) {
		const rootA = find(a);
		const rootB = find(b);
		if (rootA === rootB) continue;
		if (!sameBuilding(rootA, rootB)) continue;
		merge(rootA, rootB);
		parent.set(rootB, rootA);
	}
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
	const key = (value: unknown) => (typeof value === 'object' ? JSON.stringify(value) : value);
	return claims.filter(({ value }) => !seen.has(key(value)) && seen.add(key(value)));
}

/** Names that read the same once case and punctuation are ignored are one name. */
export function distinctNames<T extends { value: string }>(claims: T[]): T[] {
	const seen = new Set<string>();
	return claims.filter(({ value }) => {
		const key = value
			.normalize('NFKD')
			.replace(/\p{M}/gu, '')
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, '');
		return key ? !seen.has(key) && seen.add(key) : true;
	});
}

function combine({ members, campus }: Cluster, area: (record: SourceRecord) => number): Draft {
	// The most precise record gives the position, and an outline beats a point.
	const byPosition = members
		.toSorted(
			(a, b) =>
				PRECISIONS.indexOf(a.draft.location.precision) -
					PRECISIONS.indexOf(b.draft.location.precision) ||
				Number(b.shape !== null) - Number(a.shape !== null) ||
				positionRank(a.draft) - positionRank(b.draft) ||
				(b.shape && a.shape ? area(b) - area(a) : 0) ||
				compareRefs(refOf(a), refOf(b))
		)
		.map(({ draft }) => draft);
	// The operator's own publication first, then OpenStreetMap, then directories.
	const byTrust = byPosition.toSorted(
		(a, b) =>
			trustRank(a) - trustRank(b) || (a.checked < b.checked ? 1 : a.checked > b.checked ? -1 : 0)
	);
	const primary = byPosition[0] as Draft;
	const operator = distinct(byTrust.flatMap((draft) => draft.operator));
	const extra = {
		...(byTrust.some((draft) => draft.description)
			? { description: distinct(byTrust.flatMap((draft) => draft.description ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.yearBuilt)
			? { yearBuilt: distinct(byTrust.flatMap((draft) => draft.yearBuilt ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.pue)
			? { pue: distinct(byTrust.flatMap((draft) => draft.pue ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.utility)
			? { utility: distinct(byTrust.flatMap((draft) => draft.utility ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.lotSize)
			? { lotSize: distinct(byTrust.flatMap((draft) => draft.lotSize ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.networks)
			? { networks: distinct(byTrust.flatMap((draft) => draft.networks ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.carriers)
			? { carriers: distinct(byTrust.flatMap((draft) => draft.carriers ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.ixs)
			? { ixs: distinct(byTrust.flatMap((draft) => draft.ixs ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.photos)
			? { photos: distinct(byTrust.flatMap((draft) => draft.photos ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.tier)
			? { tier: distinct(byTrust.flatMap((draft) => draft.tier ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.technicalSpace)
			? { technicalSpace: distinct(byTrust.flatMap((draft) => draft.technicalSpace ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.certifications)
			? { certifications: distinct(byTrust.flatMap((draft) => draft.certifications ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.connectivity)
			? { connectivity: distinct(byTrust.flatMap((draft) => draft.connectivity ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.technical)
			? { technical: distinct(byTrust.flatMap((draft) => draft.technical ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.sustainability)
			? { sustainability: distinct(byTrust.flatMap((draft) => draft.sustainability ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.conveniences)
			? { conveniences: distinct(byTrust.flatMap((draft) => draft.conveniences ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.security)
			? { security: distinct(byTrust.flatMap((draft) => draft.security ?? [])) }
			: {}),
		...(byTrust.some((draft) => draft.datasheet)
			? { datasheet: distinct(byTrust.flatMap((draft) => draft.datasheet ?? [])) }
			: {})
	};
	// Records of different operators are never merged, so an item of one is the item of all.
	const operatorSource = byTrust.find((draft) => draft.operatorQid);
	const inherits = operator.length === 0 && !operatorSource && campus;

	// A mapped building can stand for several listed sites. Then only its own name fits it, and the
	// capacity of one of them is not that of the building.
	const isShared = members.filter(({ draft }) => isCurated(draft)).length > 1;

	return {
		kind: primary.kind,
		name: distinctNames((isShared ? byPosition : byTrust).flatMap((draft) => draft.name)),
		operator: inherits ? campus.operator : operator,
		operatorQid: inherits ? campus.operatorQid : (operatorSource?.operatorQid ?? null),
		address: distinct(byTrust.flatMap((draft) => draft.address)),
		city: distinct(byTrust.flatMap((draft) => draft.city)),
		country: primary.country,
		status: distinct(byTrust.flatMap((draft) => draft.status)),
		capacityMw: isShared ? [] : distinct(byTrust.flatMap((draft) => draft.capacityMw)),
		website: distinct(byTrust.flatMap((draft) => draft.website)),
		...extra,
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
