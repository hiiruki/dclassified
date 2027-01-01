import { areaM2, contains, distance, distanceToShape, nearBbox, type Shape } from './geo.ts';
import {
	compareCodes,
	compareOperators,
	compareSiteNames,
	type Identity,
	isNamedByCity,
	siteCodes
} from './identity.ts';
import type { SourceRecord } from './normalize.ts';
import { isAtAddress } from './street.ts';

/** A site code such as `SG3` identifies a site this far from where the operator puts it. */
export const CODE_WITHIN_M = 2_000;
/** The same for a site listed by city, measured from the center of the city. */
export const CODE_WITHIN_CITY_M = 50_000;
/** Addresses are placed along the street, a data center can be deep behind it. */
export const ADDRESS_WITHIN_M = 500;
export const BESIDE_M = 100;
/** The only site of an operator in a city must also be close to it. */
export const ONLY_WITHIN_M = 10_000;
/** Buildings of one operator this close together are one campus to someone listing cities. */
export const ONE_PLACE_M = 2_000;
/** How far from a city's center a site without a code may be to deserve a look. */
export const CITY_WITHIN_M = 25_000;

/** A mapped site, with everything that was merged into it. */
export interface Target {
	records: SourceRecord[];
	/** With the operator of the campus around it. */
	identity: Identity;
	/** The grounds of sites that are targets themselves. */
	isCampus: boolean;
}

export type Evidence = 'code' | 'street' | 'place' | 'only';

export interface ListedReview {
	listed: SourceRecord;
	record: SourceRecord;
	reason: string;
}

interface Found {
	target: Target;
	/** The nearest record of the target. */
	record: SourceRecord;
	meters: number;
	isInside: boolean;
	operators: ReturnType<typeof compareOperators>;
	codes: ReturnType<typeof compareCodes>;
	names: ReturnType<typeof compareSiteNames>;
	isAtAddress: boolean;
}

const isByCity = ({ draft }: SourceRecord) => draft.location.precision === 'city';
const isMute = ({ labels, operatorKeys }: Identity) => labels.length + operatorKeys.length === 0;
const cityOf = ({ draft }: SourceRecord) => draft.city[0]?.value ?? '';
/** `DC1` is in use everywhere, so it says nothing without the operator. */
const hasOwnCode = ({ labels }: SourceRecord) =>
	siteCodes(labels).some((code) => !/^dc\d/.test(code));

function findAround(listed: SourceRecord, targets: Target[]): Found[] {
	const { position } = listed.draft.location;
	const radius = isByCity(listed) ? CODE_WITHIN_CITY_M : CODE_WITHIN_M;
	const found: Found[] = [];
	for (const target of targets) {
		let nearest: Pick<Found, 'record' | 'meters'> | null = null;
		for (const record of target.records) {
			const point = record.draft.location.position;
			const bbox: Shape['bbox'] = record.shape?.bbox ?? [...point, ...point];
			if (!nearBbox(bbox, position, radius)) continue;
			const meters = record.shape
				? distanceToShape(record.shape, position)
				: distance(point, position);
			if (meters <= radius && (!nearest || meters < nearest.meters)) nearest = { record, meters };
		}
		if (!nearest) continue;
		const { shape } = nearest.record;
		found.push({
			...nearest,
			target,
			isInside: shape !== null && contains(shape, position),
			operators: compareOperators(listed, target.identity),
			codes: compareCodes(listed, target.identity),
			names: compareSiteNames(listed, target.identity, cityOf(listed)),
			isAtAddress: target.records.some(({ street }) => isAtAddress(listed.draft.address, street))
		});
	}
	return found.sort((a, b) => a.meters - b.meters);
}

/** One operator site can be several buildings with the same name. The largest stands for them. */
function preferTwin(found: Found[]): Found[] {
	const [first, ...rest] = found;
	const nameOf = ({ target }: Found) => [...new Set(target.identity.labels)].sort().join('|');
	const areTwins =
		first &&
		rest.every(
			(other) =>
				nameOf(other) === nameOf(first) &&
				distance(other.record.draft.location.position, first.record.draft.location.position) <=
					ADDRESS_WITHIN_M
		);
	if (!areTwins) return found;
	const size = ({ record }: Found) => (record.shape ? areaM2(record.shape) : 0);
	return [found.reduce((largest, one) => (size(one) > size(largest) ? one : largest))];
}

function byCode(listed: SourceRecord, around: Found[]): Found[] {
	const own = around.filter(({ operators }) => operators === 'same');
	const same = own.filter(({ codes }) => codes === 'same');
	if (same.length > 0) return preferTwin(same);
	const named = own.filter(({ codes, names }) => codes !== 'conflict' && names === 'same');
	if (named.length > 0) return preferTwin(named);
	const covered = own.filter(isCovered);
	if (covered.length > 0) return covered;
	if (isByCity(listed)) return [];
	// A mapped `PAR10` or `Athens 1` that names no operator.
	return around.filter(
		({ operators, codes, names, meters }) =>
			operators === 'unknown' &&
			((codes === 'same' && hasOwnCode(listed) && meters <= ADDRESS_WITHIN_M) ||
				(codes !== 'conflict' && names === 'same' && meters <= BESIDE_M))
	);
}

/** The mapped site stands for several listed ones: `NVA1/NVA2/NVA3`. */
function isCovered({ codes, names }: Found): boolean {
	return codes === 'covered' || (codes !== 'same' && codes !== 'conflict' && names === 'covered');
}

function byStreet(_: SourceRecord, around: Found[]): Found[] {
	return around.filter(
		(found) =>
			found.isAtAddress &&
			found.operators === 'same' &&
			!['conflict', 'campus', 'overlap'].includes(found.codes)
	);
}

function byPlace(listed: SourceRecord, around: Found[]): Found[] {
	if (isByCity(listed)) return [];
	const isSame = ({ operators, codes }: Found) =>
		operators === 'same' && !['conflict', 'unclear', 'campus', 'overlap'].includes(codes);
	const sharesCode = ({ operators, codes }: Found) =>
		operators === 'unknown' && ['same', 'covered'].includes(codes);
	const inside = around.filter(
		(found) =>
			found.isInside && (isMute(found.target.identity) || isSame(found) || sharesCode(found))
	);
	const buildings = inside.filter(({ record }) => record.isBuilding);
	if (inside.length > 0) return buildings.length > 0 ? buildings : inside;
	return around.filter((found) => found.meters <= BESIDE_M && isSame(found));
}

/**
 * Everything the operator has mapped in the city, when this is the only site it lists there and it
 * is all in one place. The names must not say anything else.
 */
function findOnlyPlace(listed: SourceRecord, around: Found[], all: SourceRecord[]): Found[] {
	if (!isByCity(listed)) return [];
	const siblings = all.filter(
		(other) =>
			compareOperators(listed, other) === 'same' &&
			distance(listed.draft.location.position, other.draft.location.position) <= CODE_WITHIN_CITY_M
	);
	const own = around.filter(({ operators }) => operators === 'same');
	const [first] = own;
	if (siblings.length > 1 || !first || first.meters > ONLY_WITHIN_M) return [];
	const isOnePlace = own.every(
		({ record }) =>
			distance(record.draft.location.position, first.record.draft.location.position) <= ONE_PLACE_M
	);
	const isSameStatus = own.some(({ target }) =>
		target.records.some(({ draft }) => draft.status[0]?.value === listed.draft.status[0]?.value)
	);
	return isOnePlace && isSameStatus ? own : [];
}

function byBeingOnly(listed: SourceRecord, around: Found[], all: SourceRecord[]): Found[] {
	const place = findOnlyPlace(listed, around, all);
	const [only] = place;
	const isNamed = siteCodes(listed.labels).length > 0 || isNamedByCity(listed, cityOf(listed));
	if (!isNamed || place.length !== 1 || !only) return [];
	return isNamedByCity(only.target.identity, cityOf(listed)) ? place : [];
}

/** Whether the listed site is by name the grounds of mapped ones, which stand for it. */
function isCampusByName(around: Found[], campuses: Found[]): boolean {
	const own = (found: Found[]) => found.filter(({ operators }) => operators === 'same');
	const parts = own(around).filter(({ codes }) => codes === 'campus');
	return (
		parts.length > 1 ||
		own(campuses).some(
			({ codes, names }) => codes === 'same' || (codes !== 'conflict' && names === 'same')
		)
	);
}

/** Why a listed site that matched nothing may still be one of the mapped ones. */
function findDoubts(listed: SourceRecord, around: Found[]): ListedReview[] {
	const nearest = (reason: string, accept: (found: Found) => boolean): ListedReview[] => {
		const found = around.find(accept);
		return found ? [{ listed, record: found.record, reason }] : [];
	};
	const mayBeSame = ({ operators, codes }: Found) => operators === 'same' && codes !== 'conflict';
	const atAddress = nearest(
		'listed address of a site with another code',
		(found) => found.isAtAddress && found.operators === 'same'
	);
	if (isByCity(listed)) {
		const inCity = nearest(
			'listed for a city where the operator has mapped sites',
			(found) => found.meters <= CITY_WITHIN_M && mayBeSame(found)
		);
		return inCity.length > 0 ? inCity : atAddress;
	}
	const inside = around
		.filter(({ isInside }) => isInside)
		.map(({ record, operators, codes }) => {
			const conflict = operators === 'different' ? 'different operator' : 'different name';
			const isClear = operators === 'different' || codes === 'conflict';
			const reason = isClear ? conflict : 'names and operators do not decide';
			return { listed, record, reason: `listed address inside, ${reason}` };
		});
	const doubts = [
		inside,
		// `PAR6` under another name is most likely a site that was sold.
		nearest(
			'same site code nearby, different operator',
			({ codes }) => codes === 'same' && hasOwnCode(listed)
		),
		nearest(
			'listed address near a site of the operator',
			(found) => found.meters <= ADDRESS_WITHIN_M && mayBeSame(found)
		),
		atAddress,
		nearest(
			'listed address next to a site without name and operator',
			({ target, meters }) => meters <= BESIDE_M && isMute(target.identity)
		)
	];
	return doubts.find((reviews) => reviews.length > 0) ?? [];
}

/** How much nearer than the next one a listing has to be to take a building several ones fit. */
const CLEARLY_NEARER = 2;

/** Buildings of one campus all fit by name. The one that lies there is it. */
function clearlyNearest<T extends { found: Found }>(fitting: T[]): T | null {
	const [first, second] = fitting.toSorted((a, b) => a.found.meters - b.found.meters);
	if (!first || !second || first.found.meters > BESIDE_M) return null;
	return second.found.meters > Math.max(first.found.meters, 5) * CLEARLY_NEARER ? first : null;
}

/**
 * Finds the mapped site of each site an operator lists. One listed site gets one mapped site and
 * the other way round, unless the mapped one names several. Anything else is left for a person.
 */
export interface MatchOptions {
	/** Whether several listings for one mapped site describe that same site, so all may join it. */
	together?: (a: SourceRecord, b: SourceRecord) => boolean;
}

export interface ListedMatches {
	matches: Map<SourceRecord, { target: Target; evidence: Evidence }>;
	campuses: Set<SourceRecord>;
	reviews: ListedReview[];
}

export function matchListed(
	listed: SourceRecord[],
	targets: Target[],
	{ together }: MatchOptions = {}
): ListedMatches {
	const sites = targets.filter(({ isCampus }) => !isCampus);
	const grounds = targets.filter(({ isCampus }) => isCampus);
	const around = new Map(listed.map((record) => [record, findAround(record, sites)]));
	const matches = new Map<SourceRecord, { target: Target; evidence: Evidence }>();
	/** Mapped sites with a match, and whether more listed ones may join. */
	const taken = new Map<Target, boolean>();
	const undecided = new Map<SourceRecord, ListedReview[]>();
	const doubt = (record: SourceRecord, found: Found[], reason: string) => {
		if (undecided.has(record)) return;
		undecided.set(
			record,
			found.map((one) => ({ listed: record, record: one.record, reason }))
		);
	};

	// Strongest evidence first. Each gives the mapped sites a listed one may be.
	const rules: [
		Evidence,
		(listed: SourceRecord, around: Found[], all: SourceRecord[]) => Found[]
	][] = [
		['code', byCode],
		['street', byStreet],
		['place', byPlace],
		['only', byBeingOnly]
	];
	const campuses = new Set<SourceRecord>();
	for (const [evidence, rule] of rules) {
		const claims = new Map<Target, { record: SourceRecord; found: Found }[]>();
		for (const record of listed) {
			if (matches.has(record) || campuses.has(record)) continue;
			const found = rule(record, around.get(record) ?? [], listed);
			const only =
				found.length > 1 && together
					? clearlyNearest(found.map((one) => ({ found: one })))?.found
					: found.length === 1 && found[0];
			if (only) {
				claims.set(only.target, [...(claims.get(only.target) ?? []), { record, found: only }]);
			} else if (found.length > 1) {
				doubt(record, found, 'listed site fits several mapped ones');
			}
		}
		for (const [target, claimants] of claims) {
			const isShared = claimants.every(({ found }) => isCovered(found));
			const isTogether =
				claimants.length > 1 &&
				together !== undefined &&
				claimants.every((a, i) =>
					claimants.every((b, j) => i <= j || together(a.record, b.record))
				);
			const isFree = !taken.has(target) || (isShared && taken.get(target) === true);
			if (isFree && (claimants.length === 1 || isShared || isTogether)) {
				for (const { record } of claimants) matches.set(record, { target, evidence });
				taken.set(target, isShared);
			} else {
				const best = isFree && together ? clearlyNearest(claimants) : null;
				if (best) {
					matches.set(best.record, { target, evidence });
					taken.set(target, false);
				}
				for (const { record, found } of claimants) {
					if (record !== best?.record) {
						doubt(record, [found], 'several listed sites fit this mapped one');
					}
				}
			}
		}
		// Before street and place, which would put the whole campus on one of its buildings.
		if (evidence !== 'code') continue;
		for (const record of listed) {
			if (matches.has(record) || undecided.has(record)) continue;
			const isCampus = isCampusByName(around.get(record) ?? [], findAround(record, grounds));
			if (isCampus) campuses.add(record);
		}
	}

	for (const record of listed) {
		if (matches.has(record) || !isNamedByCity(record, cityOf(record))) continue;
		if (findOnlyPlace(record, around.get(record) ?? [], listed).length > 1) campuses.add(record);
	}

	const reviews = listed
		.filter((record) => !matches.has(record) && !campuses.has(record))
		.flatMap((record) => undecided.get(record) ?? findDoubts(record, around.get(record) ?? []));
	return { matches, campuses, reviews };
}
