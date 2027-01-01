/** Words that say what a site is, not which one. */
const GENERIC = new Set(
	`building campus center centers centre centres colo colocation data datacenter datacenters
	datacentre datacentres datacentrum dc facility rechenzentrum site the`.split(/\s+/)
);
const LEGAL = new Set(
	`ab ag as aps bv co corp corporation gmbh group inc international kg limited llc llp ltd nv oy plc
	pte pty sa sarl sas spa srl`.split(/\s+/)
);

/** Half of the words must match for two names to be worth a second look. */
const SIMILAR = 0.5;
const SAME = 0.8;

export interface Identity {
	labels: string[];
	operatorKeys: string[];
}

export function words(text: string): string[] {
	const plain = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
	return plain.match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Words of a name without generic and legal words: what is left of the brand. */
export function coreWords(name: string): string[] {
	return words(name).filter((word) => !GENERIC.has(word) && !LEGAL.has(word));
}

export function nameWithoutLegalForm(name: string): string {
	const all = words(name);
	const specific = all.filter((word) => !LEGAL.has(word));
	return (specific.length > 0 ? specific : all).join(' ');
}

/**
 * Names a company used before or uses in one country, which its own list gives as its sites. Without
 * them "Interxion PAR7" and "Digital Realty PAR7" would be two data centers.
 */
const OTHER_NAMES: Record<string, string[]> = {
	'digital realty': ['interxion', 'teraco', 'ascenty', 'mcデジタル・リアルティ']
};

/** Comparable forms of an operator: its names without generic and legal words, and its item. */
export function operatorKeys(names: (string | null)[], qid: string | null | undefined): string[] {
	const keys = names.map((name) => {
		const all = words(name ?? '');
		const specific = all.filter((word) => !GENERIC.has(word) && !LEGAL.has(word));
		return (specific.length > 0 ? specific : all).join(' ');
	});
	const others = keys.flatMap((key) =>
		(OTHER_NAMES[key] ?? []).map((name) => words(name).join(' '))
	);
	return [...new Set([...keys, qid ?? '', ...others])].filter(Boolean);
}

export type OperatorMatch = 'same' | 'unknown' | 'different';

export const includesWords = (text: string, part: string) => ` ${text} `.includes(` ${part} `);

export function compareOperators(a: Identity, b: Identity): OperatorMatch {
	if (a.operatorKeys.length > 0 && b.operatorKeys.length > 0) {
		const same = a.operatorKeys.some((x) =>
			b.operatorKeys.some((y) => includesWords(x, y) || includesWords(y, x))
		);
		return same ? 'same' : 'different';
	}
	const [known, other] = a.operatorKeys.length > 0 ? [a, b] : [b, a];
	const named = other.labels.some((label) => {
		const text = words(label).join(' ');
		return known.operatorKeys.some((key) => includesWords(text, key));
	});
	return named ? 'same' : 'unknown';
}

export type NameMatch = 'same' | 'similar' | 'unknown' | 'different';
const RANK: NameMatch[] = ['same', 'similar', 'different', 'unknown'];

const isCode = (word: string) => /\d/.test(word);

/** What is left of a name is what tells one site of an operator from the next: `AM3`, `North`. */
function compareWords(a: string[], b: string[]): NameMatch {
	if (a.length === 0 || b.length === 0) return 'unknown';
	if (a.join('') === b.join('')) return 'same';
	const shared = a.filter((word) => b.includes(word));
	// `AM3` names one site. `2` and `DC2` are everywhere, so the other words must agree too.
	if (shared.some((word) => isCode(word) && !/^(dc)?\d+$/.test(word))) {
		// `JB1 East` and `JB1 West` share a campus.
		return shared.length < Math.min(a.length, b.length) ? 'similar' : 'same';
	}
	const score = (2 * shared.length) / (a.length + b.length);
	return score >= SAME ? 'same' : score >= SIMILAR ? 'similar' : 'different';
}

export function compareNames(a: Identity, b: Identity): NameMatch {
	const operator = new Set([...a.operatorKeys, ...b.operatorKeys].flatMap((key) => key.split(' ')));
	const specific = ({ labels }: Identity) =>
		labels.map((label) => [
			...new Set(
				words(label).filter((word) => !GENERIC.has(word) && !LEGAL.has(word) && !operator.has(word))
			)
		]);
	// Over all labels at once: `MIL01 DC10` and `MIL01 DC05` differ even if both have the code MIL01.
	const lacks = (x: Identity, y: Identity) => {
		const other = specific(y).flat();
		return specific(x)
			.flat()
			.some((word) => isCode(word) && !other.includes(word));
	};
	const spelledAlike = specific(a).some((x) =>
		specific(b).some((y) => x.length > 1 !== y.length > 1 && x.join('') === y.join(''))
	);
	if (!spelledAlike && lacks(a, b) && lacks(b, a)) return 'different';
	// Names that only resemble each other are not settled by a shared site code.
	const [nameA, nameB] = [specific(a)[0], specific(b)[0]];
	if (nameA && nameB && compareWords(nameA, nameB) === 'similar') return 'similar';
	const matches = specific(a).flatMap((x) => specific(b).map((y) => compareWords(x, y)));
	return RANK.find((rank) => matches.includes(rank)) ?? 'unknown';
}

const CODE =
	/(?<![\p{L}\p{N}])(?:([a-z]{1,6})-?|([A-Z]{2,4}) )0*(\d{1,3}[a-z]?(?:[.-]\d+)*)(?![\p{L}\p{N}])/giu;
const ROMAN_CODE = /(?<![\p{L}\p{N}])([A-Z]{2,4}) ([IVX]+)(?![\p{L}\p{N}])/gu;
const CODE_RANGE = /(?<![\p{L}\p{N}])([A-Z]{2,6})(\d{1,2})\s*[-–]\s*\1(\d{1,2})(?![\p{L}\p{N}])/gu;
const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii'];

/** `III`, `03` and `3` as `3`, anything else as it is. */
export function plainNumber(word: string): string {
	const roman = ROMAN.indexOf(word.toLowerCase());
	return roman === -1 ? word.replace(/^0+(?=\d)/, '') : String(roman + 1);
}

/** Codes such as `SG3`, `AMS01`, `LON-1`, `SGP 1` and `FRA VII`, as `sg3`, `ams1`, `lon1`, `sgp1`, `fra7`. */
export function siteCodes(labels: string[]): string[] {
	const codes = labels.flatMap((raw) => {
		const label = raw.normalize('NFKC').replace(CODE_RANGE, (range, letters, from, to) => {
			const [first, last] = [Number(from), Number(to)];
			if (last <= first || last - first > 20) return range;
			return Array.from({ length: last - first + 1 }, (_, i) => `${letters}${first + i}`).join(' ');
		});
		const plain = [...label.matchAll(CODE)]
			// `Phase 2` counts phases; only a code in capitals is written with a space.
			.filter(([, , spaced]) => !spaced || spaced === spaced.toUpperCase())
			.map(([, joined, spaced, number]) => `${joined ?? spaced}${number}`);
		const roman = [...label.matchAll(ROMAN_CODE)]
			.filter(([, , number = '']) => ROMAN.includes(number.toLowerCase()))
			.map(([, letters, number = '']) => `${letters}${plainNumber(number)}`);
		return [...plain, ...roman].map((code) => code.toLowerCase());
	});
	return [...new Set(codes)];
}

/** `EDCPHX1` is the code `PHX1` with the operator's own letters in front. */
export const isCodeOf = (longer: string, shorter: string): boolean =>
	longer !== shorter &&
	longer.endsWith(shorter) &&
	/^[a-z]{2,}$/.test(longer.slice(0, longer.length - shorter.length));

const lettersOf = (code: string) => /^[a-z]+/.exec(code)?.[0];
const COMPASS = ['north', 'east', 'south', 'west'];

/**
 * How the site codes of a listed site relate to those of a mapped one.
 * - `same`: they are the same
 * - `covered`: the mapped one stands for several, `NVA1/NVA2/NVA3`
 * - `campus`: the mapped one is a part of it, `MIL01` and `MIL01 DC05`
 * - `overlap`: they share a code in some other way
 * - `conflict`: each has one the other lacks
 * - `unclear`: one has a code and the other only a number, `SYD10` and `Erskine Park 1`
 * - `none`: nothing to compare
 */
export type CodeMatch = 'same' | 'covered' | 'campus' | 'overlap' | 'conflict' | 'unclear' | 'none';

const lacks = (list: string[], other: string[]) => list.some((item) => !other.includes(item));
const areApart = (a: string[], b: string[]) => lacks(a, b) && lacks(b, a);

export function compareCodes(listed: Identity, mapped: Identity): CodeMatch {
	const operators = new Set(
		[...listed.operatorKeys, ...mapped.operatorKeys].flatMap((key) => key.split(' '))
	);
	const codesOf = ({ labels }: Identity) => {
		const codes = siteCodes(labels).filter((code) => !operators.has(code));
		// A site listed as `AMS01` and as `EDCAMS01` has one code.
		return codes.filter((code) => !codes.some((other) => isCodeOf(code, other)));
	};
	const wordsOf = ({ labels }: Identity) =>
		labels.flatMap(words).filter((word) => !operators.has(word));
	/** Longer ones are house numbers. */
	const numbersOf = (identity: Identity) =>
		wordsOf(identity)
			.map(plainNumber)
			.filter((word) => /^\D*\d{1,3}\D*$/.test(word));
	const compassOf = (identity: Identity) =>
		wordsOf(identity).filter((word) => COMPASS.includes(word));

	const [a, b] = [codesOf(listed), codesOf(mapped)];
	if (a.length > 0 && b.length > 0) {
		if (areApart(a, b)) {
			// `FRA03A` is a part of `FRA03`.
			return b.some((code) => /\d[a-z]$/.test(code) && a.includes(code.slice(0, -1)))
				? 'overlap'
				: 'conflict';
		}
		if (areApart(compassOf(listed), compassOf(mapped))) return 'conflict';
		if (!lacks(b, a)) return lacks(a, b) ? 'overlap' : 'same';
		return new Set(b.map(lettersOf)).size === 1 ? 'covered' : 'campus';
	}
	if (areApart(compassOf(listed), compassOf(mapped))) return 'conflict';
	if (!areApart(numbersOf(listed), numbersOf(mapped))) return 'none';
	// `San Antonio III` is not `San Antonio IV`. `SYD10` may well be `Erskine Park 1`.
	return a.length === 0 && b.length === 0 ? 'conflict' : 'unclear';
}

/** What a name says besides the operator, the city and general words. */
function restOf(label: string, city: string[], operators: Set<string>) {
	const specific = words(label).filter(
		(word) => !GENERIC.has(word) && !LEGAL.has(word) && !operators.has(word)
	);
	const rest = specific.filter((word) => !city.includes(word)).map(plainNumber);
	return { hasCity: rest.length < specific.length, rest: [...new Set(rest)].sort() };
}

/** `SAT3` in San Antonio says the same as `San Antonio III`: the letters come from the city. */
function restOfCode(code: string, city: string[]) {
	const [, letters = '', number = ''] = /^([a-z]{2,4})(\d+)$/.exec(code) ?? [];
	let at = 0;
	for (const letter of city.join('')) if (letter === letters[at]) at++;
	const isFromCity = letters !== '' && city[0]?.[0] === letters[0] && at === letters.length;
	return isFromCity ? { hasCity: true, rest: [number] } : null;
}

/** Compares names without site codes, given the city the listed site is in. */
export function compareSiteNames(
	listed: Identity,
	mapped: Identity,
	cityName: string
): 'same' | 'covered' | 'different' {
	const city = words(cityName);
	const operators = new Set(
		[...listed.operatorKeys, ...mapped.operatorKeys].flatMap((key) => key.split(' '))
	);
	const [code, ...moreCodes] = siteCodes(listed.labels);
	const name =
		(code && moreCodes.length === 0 && restOfCode(code, city)) ||
		restOf(listed.labels[0] ?? '', city, operators);
	const isNumber = (word: string) => /^\d+$/.test(word);
	if (name.rest.length === 0) return 'different';
	const isOnlyNumber = name.rest.every(isNumber);
	// A number alone is only a name together with the city: `Building 2` is everywhere.
	if (isOnlyNumber && !name.hasCity) return 'different';
	const others = mapped.labels
		.map((label) => restOf(label, city, operators))
		.filter(({ hasCity }) => hasCity || !isOnlyNumber);
	if (others.some(({ rest }) => rest.join(' ') === name.rest.join(' '))) return 'same';
	const isCovered = others.some(
		({ rest }) =>
			rest.filter(isNumber).length > 1 &&
			name.rest.some(isNumber) &&
			!lacks(name.rest, rest) &&
			!lacks(
				rest.filter((word) => !isNumber(word)),
				name.rest
			)
	);
	return isCovered ? 'covered' : 'different';
}

/** Whether the names say nothing but the operator and the city. */
export function isNamedByCity(site: Identity, cityName: string): boolean {
	const operators = new Set(site.operatorKeys.flatMap((key) => key.split(' ')));
	return site.labels.every(
		// What follows a comma is the country or state.
		(label) => restOf(label.split(',')[0] ?? '', words(cityName), operators).rest.length === 0
	);
}

/** Whether every word of the site's names is a number, generic, or known from the campus. */
export function fitsCampus(names: string[], campus: Identity): boolean {
	const known = new Set([...campus.labels, ...campus.operatorKeys].flatMap(words));
	return names.flatMap(words).every((word) => isCode(word) || GENERIC.has(word) || known.has(word));
}

/** What tells one building of a campus from the next: `DC2`, `Building 3`, `Bldg B`. */
export const designators = (labels: string[]) =>
	new Set(
		labels
			.flatMap(words)
			.map(plainNumber)
			.filter((word) => /\d/.test(word) || /^[a-z]$/.test(word))
	);
