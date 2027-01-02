import lostHosts from '../data/lost-hosts.json' with { type: 'json' };
import rejectedOsm from '../data/osm-rejected.json' with { type: 'json' };
import type { Facility, Status } from '../src/lib/data/schema.ts';
import type { LocateCountry } from './country.ts';
import {
	assembleRings,
	createShape,
	interiorPoint,
	type LonLat,
	type Ring,
	round,
	type Shape
} from './geo.ts';
import { nameWithoutLegalForm, operatorKeys } from './identity.ts';
import { type Street, streetOf } from './street.ts';

interface Point {
	lat: number;
	lon: number;
}

export interface OsmElement {
	type: 'node' | 'way' | 'relation';
	id: number;
	lat?: number;
	lon?: number;
	geometry?: Point[];
	members?: { type: string; role: string; geometry?: Point[] }[];
	tags: Record<string, string>;
}

/** A facility before it has an ID. */
export type Draft = Omit<Facility, 'id' | 'slug'>;

/** One element or curated entry, with what dedupe needs to compare it. */
export interface SourceRecord {
	draft: Draft;
	/** Mapped outline of the building or the area. Null for a point. */
	shape: Shape | null;
	/** The outline is a building, not the grounds around one. */
	isBuilding: boolean;
	/** Names and the operator's own site code. */
	labels: string[];
	operatorKeys: string[];
	/** Null when the source gives no house number, or gives it in free text only. */
	street: Street | null;
	/** Refs of directory listings that a curated entry says are this site. */
	same?: string[];
	/**
	 * A point whose only evidence is the data-center tag and a name. Kept only when another source
	 * publishes the same site.
	 */
	bare?: boolean;
}

export interface Skipped {
	ref: string;
	reason: string;
}

/** Bidirectional controls can reverse how a name reads; the rest is invisible. */
const INVISIBLE = /[\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

export function cleanText(raw: string | undefined): string | null {
	const text = (raw ?? '')
		.normalize('NFC')
		.replace(INVISIBLE, '')
		.replace(/[\p{Cc}\s]+/gu, ' ')
		.trim();
	return text || null;
}

/**
 * Domains that sources still give as a website: `taken` now show gambling, a shop or a sales page,
 * and `gone` no longer exist, so the next owner can show anything.
 */
const LOST = new Set([...lostHosts.taken, ...lostHosts.gone]);

export const isLostHost = (url: string) =>
	URL.canParse(url) && LOST.has(new URL(url).hostname.replace(/^www\./, ''));

export function cleanUrl(raw: string | null | undefined): string | null {
	const text = cleanText(raw ?? undefined);
	if (!text || !URL.canParse(text)) return null;
	const url = new URL(text);
	const isWeb = url.protocol === 'https:' || url.protocol === 'http:';
	return isWeb && !url.username && !url.password && !isLostHost(text) ? url.href : null;
}

const isSet = (value: string | undefined) => value !== undefined && value !== 'no';
const SUBJECTS = ['telecom', 'building', 'industrial', 'landuse'];
const GONE = ['abandoned', 'demolished', 'destroyed', 'disused', 'razed', 'removed', 'ruins'];

/** -1, 0 or 1. A year or month is compared as a whole: `2026` is neither past nor future in 2026. */
function compareToDay(date: string | undefined, day: string): number {
	if (!date || !/^\d{4}(-\d{2}){0,2}$/.test(date)) return 0;
	const sameLength = day.slice(0, date.length);
	return date < sameLength ? -1 : date > sameLength ? 1 : 0;
}

/** Null when the element is mapped as no longer in use on the given day. */
export function statusOf(tags: OsmElement['tags'], today: string): Status | null {
	const has = (prefix: string) => SUBJECTS.some((subject) => isSet(tags[`${prefix}:${subject}`]));
	if (GONE.some((key) => tags[key] === 'yes')) return null;
	if (compareToDay(tags.end_date, today) < 0) return null;
	// Checked first: a site tagged both ways has at most been announced.
	if (isSet(tags.proposed) || has('proposed') || has('planned')) return 'planned';
	if (
		isSet(tags.construction) ||
		has('construction') ||
		tags.building === 'construction' ||
		tags.landuse === 'construction'
	) {
		return 'construction';
	}
	if ([tags.start_date, tags.opening_date].some((date) => compareToDay(date, today) > 0)) {
		// A mapped building that opens later is there already. Without one there is only the date.
		return isSet(tags.building) ? 'construction' : 'planned';
	}
	return 'operating';
}

const REJECTED_OSM = new Map(rejectedOsm.entries.map(({ ref, reason }) => [ref, reason]));
const BARE_POINT_TAGS = new Set(['telecom', 'construction:telecom', 'proposed:telecom']);
const NAME_TAG = /^(?:name(?::.*)?|int_name(?::.*)?|alt_name(?::.*)?|official_name(?::.*)?)$/;
const OTHER_AMENITY = new Set(['internet_cafe', 'library', 'parking']);
const OTHER_MAN_MADE = new Set(['mast', 'tower']);
const OTHER_BUILDING = new Set(['school', 'house', 'shed']);

/** Why an OpenStreetMap element is not a data center, before matching against other sources. */
export function osmIssue(element: OsmElement): string | null {
	const { tags } = element;
	const reviewed = REJECTED_OSM.get(`osm:${element.type}/${element.id}`);
	if (reviewed) return `reviewed as not a data center (${reviewed})`;
	if (tags.shop) return `mapped as a shop (${tags.shop})`;
	if (tags.amenity && OTHER_AMENITY.has(tags.amenity))
		return `mapped as ${tags.amenity.replace('_', ' ')}`;
	if (tags.man_made && OTHER_MAN_MADE.has(tags.man_made)) return `mapped as a ${tags.man_made}`;
	if (tags.building && OTHER_BUILDING.has(tags.building)) return `mapped as a ${tags.building}`;
	return null;
}

const VAGUE_LOCATION =
	/\b(approximate|estimated|unknown) (location|position|point)\b|\b(location|position)\b[^.,;\n]{0,40}\b(approximated?|estimated|unknown)\b/i;
/** In a `fixme` these ask for what is missing. */
const LOCATION_WANTED = /\bexact (location|position)\b|\bubicaci[oó]n real\b/i;
/** The building is known, the room is not. */
const INSIDE_BUILDING = /\b(in|inside|within) (this |the )?building\b/i;

/** Whether the mapper wrote that the place itself, not only its outline, is a guess. */
export function isLocationVague(tags: OsmElement['tags']): boolean {
	return Object.entries(tags).some(([key, text]) => {
		const subject = key.split(':')[0]?.toLowerCase() ?? '';
		if (!['name', 'note', 'fixme', 'description'].includes(subject)) return false;
		if (INSIDE_BUILDING.test(text)) return false;
		return VAGUE_LOCATION.test(text) || (subject === 'fixme' && LOCATION_WANTED.test(text));
	});
}

const hasOtherScript = (text: string) => /[^\P{L}\p{Script=Latin}]/u.test(text);

/** A Latin-script name reads first; the local name stays as a second claim. */
function localized(tags: OsmElement['tags'], key: string, latinKeys: string[]): string[] {
	const local = cleanText(tags[key]);
	if (local && !hasOtherScript(local)) return [local];
	const latin = latinKeys
		.map((latinKey) => cleanText(tags[latinKey]))
		.filter((name) => name !== null && !hasOtherScript(name));
	return [...new Set([...latin, local])].filter((name) => name !== null);
}

/** Countries that write the house number before the street. */
const NUMBER_FIRST = new Set(
	'AU BD CA EG FR GB GG GH HK IE IL IM IN JE KE LK LU MA MC MT MY NC NG NZ PF PH PK PR RE SG TH TN US VN ZA'.split(
		' '
	)
);

function addressOf(tags: OsmElement['tags'], country: string): string | null {
	const full = cleanText(tags['addr:full']);
	if (full) return full;
	const [number, street, postcode, city, state] = [
		tags['addr:housenumber'],
		tags['addr:street'] ?? tags['addr:place'],
		tags['addr:postcode'],
		tags['addr:city'],
		tags['addr:state']
	].map(cleanText);
	if (!street) return null;
	const join = (separator: string, ...parts: (string | null | undefined)[]) =>
		parts.filter(Boolean).join(separator);
	return NUMBER_FIRST.has(country)
		? join(', ', join(' ', number, street), city, join(' ', state, postcode))
		: join(', ', join(' ', street, number), join(' ', postcode, city), state);
}

function toRing(points: Point[] | undefined): Ring {
	return (points ?? []).map(({ lon, lat }): LonLat => [lon, lat]);
}

/** Null when no member or way closes into an area. */
export function shapeOf(element: OsmElement): Shape | null {
	if (element.type === 'way') {
		const outers = assembleRings([toRing(element.geometry)]);
		return outers.length > 0 ? createShape(outers) : null;
	}
	const ways = (element.members ?? []).filter(({ type }) => type === 'way');
	const rings = (members: typeof ways) =>
		assembleRings(members.map(({ geometry }) => toRing(geometry)));
	const outers = rings(ways.filter(({ role }) => role !== 'inner' && role !== 'part'));
	return outers.length > 0
		? createShape(outers, rings(ways.filter(({ role }) => role === 'inner')))
		: null;
}

/**
 * The item most elements give for an operator name, by `nameWithoutLegalForm`. A few elements carry another company's item,
 * which would put that company's website on the record.
 */
export function commonQids(elements: OsmElement[]): Map<string, string> {
	const counts = new Map<string, Map<string, number>>();
	for (const { tags } of elements) {
		const qid = tags['operator:wikidata'];
		if (!qid || !/^Q\d+$/.test(qid)) continue;
		for (const text of [tags.operator, tags['operator:short']]) {
			const name = nameWithoutLegalForm(cleanText(text) ?? '');
			if (!name) continue;
			const forName = counts.get(name) ?? new Map<string, number>();
			counts.set(name, forName.set(qid, (forName.get(qid) ?? 0) + 1));
		}
	}
	return new Map(
		[...counts].map(([name, qids]) => [
			name,
			[...qids].reduce((best, next) => (next[1] > best[1] ? next : best))[0]
		])
	);
}

function toRecord(
	element: OsmElement,
	accessed: string,
	locate: LocateCountry,
	qids: Map<string, string>
): SourceRecord | string {
	const { type, id, tags } = element;
	const status = statusOf(tags, accessed);
	if (!status) return 'mapped as no longer in use';
	const issue = osmIssue(element);
	if (issue) return issue;
	const shape = type === 'node' ? null : shapeOf(element);
	if (type !== 'node' && !shape) return 'outline does not close';

	const source = `https://www.openstreetmap.org/${type}/${id}`;
	const claims = <T>(...values: (T | null)[]) =>
		values.filter((value) => value !== null).map((value) => ({ value, source, accessed }));

	const position = round(
		shape ? interiorPoint(shape) : [element.lon as number, element.lat as number],
		6
	);
	const country = locate(position, tags['addr:country']) ?? '';
	const isBuilding = shape !== null && isSet(tags.building);
	const isVague = isLocationVague(tags);

	const names = localized(tags, 'name', ['name:en', 'int_name']);
	const operators = localized(tags, 'operator', ['operator:en']);
	const taggedQid = /^Q\d+$/.exec(tags['operator:wikidata'] ?? '')?.[0] ?? null;
	const usualQid = qids.get(nameWithoutLegalForm(cleanText(tags.operator) ?? ''));
	const operatorQid = usualQid && usualQid !== taggedQid ? null : taggedQid;
	const website = cleanUrl(tags.website) ?? cleanUrl(tags['contact:website']);
	const code = cleanText(tags.ref);

	return {
		draft: {
			kind: 'site',
			name: claims(...names),
			operator: claims(...operators),
			operatorQid,
			address: claims(addressOf(tags, country)),
			city: claims(cleanText(tags['addr:city'])),
			country,
			status: claims(status),
			// The power tags in use (`it_power`, `input:electricity`, `data_center:power`) have no
			// definition on the OSM wiki, so there is no saying what their numbers measure.
			capacityMw: [],
			website: claims(website),
			location: {
				position,
				precision: isVague ? 'city' : isBuilding ? 'building' : 'address',
				source,
				accessed
			},
			footprint:
				isBuilding && !isVague
					? shape.outers.map((ring) => ring.map((point) => round(point, 6)))
					: null,
			refs: [`osm:${type}/${id}`],
			checked: accessed,
			removed: null
		},
		shape,
		isBuilding,
		labels: code ? [...names, code] : names,
		operatorKeys: operatorKeys(
			[...operators, cleanText(tags['operator:short'])],
			operatorQid ?? usualQid
		),
		street: streetOf(
			cleanText(tags['addr:street'] ?? tags['addr:place']),
			cleanText(tags['addr:housenumber'])
		),
		...(type === 'node' &&
		Object.keys(tags).every((key) => BARE_POINT_TAGS.has(key) || NAME_TAG.test(key))
			? { bare: true }
			: {})
	};
}

export function normalize(
	elements: OsmElement[],
	accessed: string,
	locate: LocateCountry
): { records: SourceRecord[]; skipped: Skipped[]; qids: Map<string, string> } {
	const qids = commonQids(elements);
	const records: SourceRecord[] = [];
	const skipped: Skipped[] = [];
	for (const element of elements) {
		const record = toRecord(element, accessed, locate, qids);
		if (typeof record === 'string') {
			skipped.push({ ref: `osm:${element.type}/${element.id}`, reason: record });
		} else {
			records.push(record);
		}
	}
	const homeless = records.filter(({ draft }) => !draft.country).map(({ draft }) => draft.refs[0]);
	if (homeless.length > 0) throw new Error(`No country found for ${homeless.join(', ')}`);
	return { records, skipped, qids };
}
