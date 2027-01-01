import type { Facility } from '../src/lib/data/schema.ts';
import { designators, operatorKeys } from './identity.ts';
import { cleanText } from './normalize.ts';

/** Facts whose claims must agree: the displayed claim is the most trusted one. */
export const FACT_FIELDS = [
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'lotSize',
	'networks',
	'carriers',
	'ixs'
] as const;

/**
 * Drops conflicting lower-priority claims from directory snapshots for fact fields.
 * Claims are already ordered by trust (operator/curated, OSM, then directories), so
 * the first claim is the one displayed and kept; older disagreeing claims are removed.
 */
export function cleanFactClaims(active: Facility[]): number {
	let removed = 0;
	for (const facility of active) {
		for (const field of FACT_FIELDS) {
			const claims = facility[field];
			if (!Array.isArray(claims) || claims.length <= 1) continue;
			removed += claims.length - 1;
			(facility as unknown as Record<string, unknown>)[field] = [claims[0]];
		}
	}
	return removed;
}

const ENTITIES: Record<string, string> = {
	...{ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' },
	...{ auml: 'ä', ouml: 'ö', uuml: 'ü', Auml: 'Ä', Ouml: 'Ö', Uuml: 'Ü', szlig: 'ß' }
};
const TAG =
	/<\/?(?:a|b|br|div|em|font|h[1-6]|i|img|li|ol|p|span|strong|su[bp]|t[dr]|table|u|ul)(?:\s[^<>]*)?\/?>/gi;

/** UTF-8 that was read as Latin-1 once: `JosÃ©` is `José`. Anything else is left as it is. */
function repairEncoding(text: string): string {
	const isLatin1 = [...text].every((letter) => letter.charCodeAt(0) < 0x100);
	if (!isLatin1 || !/[ÃÂ][\u0080-\u00bf]/.test(text)) return text;
	const repaired = Buffer.from(text, 'latin1').toString('utf8');
	return repaired.includes('\ufffd') ? text : repaired;
}

/** Text as its author meant it: without markup, HTML codes, broken letters or invisible signs. */
export function repairText(raw: string): string | null {
	const plain = raw.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (code, decimal, hex, name) => {
		const point = decimal ? Number(decimal) : hex ? Number.parseInt(hex, 16) : 0;
		if (point > 0 && point <= 0x10ffff) return String.fromCodePoint(point);
		return ENTITIES[name] ?? code;
	});
	const text = cleanText(repairEncoding(plain.replace(TAG, ' ')));
	// A letter that was lost for good cannot be guessed.
	return text?.includes('\ufffd') ? null : text;
}

/** Sentences of the directories that say nothing about a site. */
const FILLER = [
	/Please see the profile for further details\.?/gi,
	/Please pass the captcha check to continue\.?/gi,
	/Please visit the website of .{1,90}? for further details about .{1,140}?(?:\.(?=\s|$)|$)/gi
];

function repairDescription(raw: string): string | null {
	const text = repairText(FILLER.reduce((left, filler) => left.replace(filler, ' '), raw));
	return text && /\p{L}/u.test(text) && !/^https?:\S+$/.test(text) ? text : null;
}

/** A page that was read letter by letter gives a list of single letters. */
const isSpelledOut = (list: string[]) =>
	list.length > 2 && list.filter((item) => item.length === 1).length > list.length / 2;

const STANDARD = /^(?:EN|FISC|HIPAA|ISAE|ISO|LEED|OHSAS|PCI|SOC|SSAE|TVRA)\b/;

/** `ISO 9001, ISO 27001, PCI DSS` are three. A comma in brackets or in a sentence is not a list. */
function splitStandards(item: string): string[] {
	const parts = item.split(/,\s*(?![^()]*\))/);
	const named = parts.filter((part) => STANDARD.test(part)).length;
	return named > 1 && named >= parts.length / 2 ? parts : [item];
}

function repairList(list: string[], isStandards: boolean): string[] | null {
	if (isSpelledOut(list)) return null;
	const items = list
		.flatMap((item) => (isStandards ? splitStandards(item) : [item]))
		.map(repairText)
		.filter((item) => item !== null);
	return items.length > 0 ? [...new Set(items)] : null;
}

/** A city without its postcode, or null when nothing else is there. */
export function repairCity(raw: string): string | null {
	const text = repairText(raw)
		?.replace(/(?:,\s*|\s+|^)\d{4,}$/, '')
		.replace(/[\s,]+$/, '');
	if (!text) return null;
	const isShouted = text.length > 3 && text === text.toUpperCase() && /^[\p{Lu}\s-]+$/u.test(text);
	return isShouted
		? text.toLowerCase().replace(/(?<=^|[\s-])\p{L}/gu, (letter) => letter.toUpperCase())
		: text;
}

interface Claim<T> {
	value: T;
	source: string;
	accessed: string;
}

function keep<T>(claims: Claim<T>[], repair: (value: T) => T | null): Claim<T>[] {
	const seen = new Set<string>();
	return claims.flatMap((claim) => {
		const value = repair(claim.value);
		const key = JSON.stringify(value);
		if (value === null || seen.has(key)) return [];
		seen.add(key);
		return [value === claim.value ? claim : { ...claim, value }];
	});
}

const TEXTS = ['name', 'operator', 'utility', 'lotSize', 'tier', 'technicalSpace'] as const;
const LISTS = [
	'certifications',
	'connectivity',
	'technical',
	'sustainability',
	'conveniences',
	'security'
] as const;

/** Repairs the text of every claim, and drops those that are left empty. */
export function repairClaims(facilities: Facility[]): void {
	for (const facility of facilities) {
		for (const field of TEXTS) {
			const claims = facility[field];
			if (claims) facility[field] = keep(claims, repairText);
		}
		facility.address = keep(facility.address, (value) =>
			/^(?:undisclosed|not disclosed)\b/i.test(value) ? null : repairText(value)
		);
		facility.city = keep(facility.city, repairCity);
		if (facility.description) {
			facility.description = keep(facility.description, repairDescription);
		}
		for (const field of LISTS) {
			const claims = facility[field];
			if (claims) {
				facility[field] = keep(claims, (value) => repairList(value, field === 'certifications'));
			}
		}
	}
}

/** A text on the sites of this many operators is about a market or a map, not about a site. */
const SHARED_BY = 4;

/** Drops facts that cannot be true. `year` is the year the sources were read. */
export function dropImpossible(active: Facility[], year: number): void {
	const describes = new Map<string, Set<string>>();
	for (const { description, operator } of active) {
		const [key] = operatorKeys([operator[0]?.value ?? null], null);
		if (!key) continue;
		for (const { value } of description ?? []) {
			describes.set(value, (describes.get(value) ?? new Set()).add(key));
		}
	}
	for (const facility of active) {
		facility.description &&= facility.description.filter(
			({ value }) => (describes.get(value)?.size ?? 0) < SHARED_BY
		);
		// All of the energy reaching the computers is a limit, not a measurement.
		facility.pue &&= facility.pue.filter(({ value }) => value > 1);
		// `2027` is the year next to the capacity. Real figures that large are round.
		facility.capacityMw = facility.capacityMw.filter(
			({ value }) => !(value > 2000 && value < 2050 && value % 50 !== 0)
		);
		// The year belongs to a building that came before, or to one that is still to come.
		const isOperating = facility.status[0]?.value === 'operating';
		facility.yearBuilt &&= facility.yearBuilt.filter(({ value }) =>
			isOperating ? value <= year : value >= year
		);
	}
}

/**
 * A directory that lists `IAD1` gives the capacity of the campus, also when the site is `IAD1-A`.
 * The listing that counts the building as the site does knows better.
 */
export function preferOwnCapacity(active: Facility[]): void {
	for (const { name, capacityMw } of active) {
		const own = designators(name.slice(0, 1).map(({ value }) => value));
		const countedBy = (source: string) =>
			designators(name.filter((claim) => claim.source === source).map(({ value }) => value));
		const first = capacityMw[0] && countedBy(capacityMw[0].source);
		if (!first?.size || first.size >= own.size || !first.isSubsetOf(own)) continue;
		const better = capacityMw.findIndex(({ source }) => {
			const counted = countedBy(source);
			return counted.size === own.size && counted.isSubsetOf(own);
		});
		if (better > 0) capacityMw.unshift(...capacityMw.splice(better, 1));
	}
}

const fold = (city: string) =>
	city
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
/** Where accents are more likely a slip, or in Japan a way to write its names for others. */
const WITHOUT_ACCENTS = new Set(['AU', 'GB', 'IE', 'JP', 'NZ', 'US', 'ZA']);

/**
 * One spelling per city and country. The one with accents is the local one, `Zürich` over `Zurich`,
 * unless it is as rare as a slip. Otherwise the most common one.
 */
export function unifyCities(active: Facility[]): void {
	const spellings = new Map<string, Map<string, number>>();
	const keyOf = (country: string, city: string) => `${country} ${fold(city)}`;
	for (const { city, country } of active) {
		for (const { value } of city) {
			const counts = spellings.get(keyOf(country, value)) ?? new Map<string, number>();
			counts.set(value, (counts.get(value) ?? 0) + 1);
			spellings.set(keyOf(country, value), counts);
		}
	}
	const accents = (text: string) => text.normalize('NFD').length - text.normalize('NFC').length;
	const best = new Map(
		[...spellings].map(([key, counts]) => {
			const isPlain = WITHOUT_ACCENTS.has(key.slice(0, 2));
			const total = counts.values().reduce((sum, count) => sum + count, 0);
			const [first] = [...counts]
				.filter(([, count]) => isPlain || count * 10 > total)
				.sort(([a, x], [b, y]) =>
					isPlain
						? y - x || accents(a) - accents(b) || (a < b ? -1 : 1)
						: accents(b) - accents(a) || y - x || (a < b ? -1 : 1)
				);
			return [key, first?.[0]];
		})
	);
	for (const facility of active) {
		facility.city = keep(
			facility.city,
			(value) => best.get(keyOf(facility.country, value)) ?? value
		);
	}
}
