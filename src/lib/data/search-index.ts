import MiniSearch from 'minisearch';
import { parseCoordinates } from './coordinates.ts';
import { countryName } from './labels.ts';
import type { SearchIndex } from './schema.ts';
import type { SearchResult } from './search.ts';
import type { Site } from './sites.ts';

/** What Unicode decomposition does not turn into plain letters. */
const LETTERS: Record<string, string> = {
	ß: 'ss',
	æ: 'ae',
	œ: 'oe',
	ø: 'o',
	đ: 'd',
	ð: 'd',
	þ: 'th',
	ł: 'l',
	ı: 'i',
	ħ: 'h'
};
/** Written without spaces, so every letter counts as a word. */
const UNSPACED = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}]/gu;
/** `IAD-39` and `iad 39` mean the same as `IAD39`. */
const SPLIT_CODE = /(?<!\S)(\p{L}{1,4}) (\d{1,5})(?!\S)/gu;
const CODE = /^(\p{L}+)(\d+)$/u;

/** Words without case, accents and punctuation, one space between them. */
export function fold(text: string): string {
	const plain = text
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[ßæœøđðþłıħ]/g, (letter) => LETTERS[letter] ?? letter)
		.replace(UNSPACED, ' $& ');
	return (plain.match(/[\p{L}\p{N}]+/gu) ?? []).join(' ').replace(SPLIT_CODE, '$1$2');
}

const shortNames = new Intl.DisplayNames(['en'], { type: 'region', style: 'short' });
/** Common, and not among the names above. */
const COUNTRY_CODES: Record<string, string[]> = { US: ['usa'], AE: ['uae'] };

/** Amazon Web Services is AWS to everyone. */
function operatorNames(operator: string): string[] {
	const name = fold(operator);
	const words = name.split(' ');
	return words.length > 2 ? [name, words.map((word) => word[0]).join('')] : [name];
}

type Group = Exclude<SearchResult, { kind: 'site' | 'coordinates' }>;
type EntryResult = Exclude<SearchResult, { kind: 'coordinates' }>;

/** Every text is folded. */
interface Entry {
	id: number;
	result: EntryResult;
	/** What it is called. Only a site can also be found by the other fields alone. */
	name: string[];
	operator: string[];
	city: string[];
	country: string[];
	other: string[];
}

function createEntries(sites: Site[], words: SearchIndex): Entry[] {
	const others = new Map(words.map(([id, ...rest]) => [id, rest]));
	const entries: Entry[] = [];
	const groups = new Map<string, { result: Group; name: string[] }>();

	/** Counts the site in, and gives the names of the group. */
	function join(result: Group, inCountry: string[], createNames: () => string[]): string[] {
		const key = [result.kind, 'name' in result ? result.name : result.code, inCountry[0]].join('|');
		let group = groups.get(key);
		if (!group) {
			group = { result, name: createNames() };
			groups.set(key, group);
			const { name } = group;
			const id = entries.length;
			entries.push({ id, result, name, operator: [], city: [], country: inCountry, other: [] });
		}
		group.result.count++;
		return group.name;
	}

	for (const { id, name, operator, city, country: code } of sites) {
		const country = join({ kind: 'country', code, count: 0 }, [], () => [
			fold(countryName(code)),
			fold(shortNames.of(code) ?? code),
			fold(code),
			...(COUNTRY_CODES[code] ?? [])
		]);
		const operatorWords = operator
			? join({ kind: 'operator', name: operator, count: 0 }, [], () => operatorNames(operator))
			: [];
		const cityWords = city
			? join({ kind: 'city', name: city, country: code, count: 0 }, country, () => [fold(city)])
			: [];
		const [address, ...other] = others.get(id) ?? [];
		entries.push({
			id: entries.length,
			result: { kind: 'site', id, ...(!name && address && { address }) },
			name: name ? [fold(name)] : [],
			operator: operatorWords,
			city: cityWords,
			country,
			other: [...(address ? [address] : []), ...other].map(fold)
		});
	}
	return entries;
}

/** Operators, countries and cities of one kind above the sites, besides those typed in full. */
const MAX_SIMILAR = 4;
/** With this many matches the words were probably right. With fewer, one may have a typo. */
const ENOUGH = 10;
/** True of every site, but in the name of only a few. */
const GENERIC = /(?<!\S)data ?cent(?:er|re)s?(?!\S)/g;

/** Both are described in `SiteSearch`. */
export type SearchIndexer = ReturnType<typeof createIndex>;

export function createIndex(sites: Site[], words: SearchIndex) {
	const entries = createEntries(sites, words);
	const isSite = ({ result }: Entry) => result.kind === 'site';
	const size = ({ result }: Entry) => (result.kind === 'site' ? 1 : result.count);
	const largest = entries.filter((entry) => !isSite(entry)).sort((a, b) => size(b) - size(a));

	const index = new MiniSearch<Entry>({
		fields: ['name', 'operator', 'city', 'country', 'other'],
		stringifyField: (names: string[]) => names.join(' '),
		tokenize: (text) => text.split(' '),
		// The parts of a code are words too: `iad` finds IAD39.
		processTerm: (term) => {
			const [, letters, digits] = CODE.exec(term) ?? [];
			return letters && digits ? [term, letters, digits] : term;
		},
		searchOptions: {
			processTerm: (term) => term,
			boost: { name: 3, operator: 2, city: 2 },
			combineWith: 'AND'
		}
	});
	index.addAll(entries);

	/** `typos`: letters that may be wrong in a word. Codes and short words have to be right. */
	const search = (text: string, typos: number) =>
		index.search(text, {
			prefix: (_, position, terms) => typos > 0 || position === terms.length - 1,
			fuzzy: (term) =>
				/\d/.test(term) || term.length < 4 ? 0 : Math.min(typos, term.length < 6 ? 1 : 2)
		});

	/** Everything that matches, best first. */
	function rank(text: string): Entry[] {
		const telling = text.replace(GENERIC, '').trim().replace(/ +/g, ' ') || text;
		const ranks = new Map<Entry, { quality: number; score: number }>();
		for (const typos of [0, 1, 2]) {
			if (ranks.size >= (typos === 1 ? ENOUGH : 1)) break;
			for (const { id, score, match } of search(telling, typos)) {
				const entry = entries[id] as Entry;
				if (ranks.has(entry)) continue;
				const { name } = entry;
				const isGroup = !isSite(entry);
				// France does not mean each of its cities. Paris, France does mean one.
				if (isGroup && !Object.values(match).some((fields) => fields.includes('name'))) continue;
				let quality = 0;
				if (typos === 0) {
					const isWhole = name.some((known) => ` ${known} `.includes(` ${text} `));
					// The beginning of a word is enough for a group, but not the beginning of a code.
					quality = isWhole || (isGroup && !/\d/.test(text)) ? 2 : 1;
					if (isGroup && name.includes(text)) quality = 3;
				}
				ranks.set(entry, { quality, score });
			}
		}
		return [...ranks]
			.sort(
				([a, one], [b, two]) =>
					two.quality - one.quality ||
					Number(isSite(a)) - Number(isSite(b)) ||
					size(b) - size(a) ||
					two.score - one.score
			)
			.map(([entry]) => entry);
	}

	return {
		find(query: string, limit: number): SearchResult[] {
			const coordinates = parseCoordinates(query);
			const text = fold(query);
			const similar = { operator: 0, country: 0, city: 0 };
			const found = (text ? rank(text) : query.trim() ? [] : largest)
				.filter(({ name, result: { kind } }) => {
					if (kind === 'site' || (text && name.includes(text))) return true;
					return similar[kind]++ < MAX_SIMILAR;
				})
				.map(({ result }) => result);
			return [
				...(coordinates ? [{ kind: 'coordinates' as const, ...coordinates }] : []),
				...found
			].slice(0, limit);
		},
		sites(query: string): number[] {
			if (parseCoordinates(query)) return [];
			const text = fold(query);
			if (!text) return [];
			return rank(text).flatMap(({ result }) => (result.kind === 'site' ? [result.id] : []));
		}
	};
}
