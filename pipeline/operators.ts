import type { Facility } from '../src/lib/data/schema.ts';
import { includesWords, nameWithoutLegalForm, operatorKeys } from './identity.ts';

type Counts = Map<string, number>;

interface Spelling {
	/** Lower-case name without legal form. */
	name: string;
	/** The same without words such as "data center". */
	key: string;
	sites: number;
	/** Sites by each way it is written, by Wikidata item and by country. */
	written: Counts;
	items: Counts;
	countries: Counts;
}

function add(counts: Counts, value: string): void {
	counts.set(value, (counts.get(value) ?? 0) + 1);
}

function mostCommon(counts: Counts): string | null {
	const ranked = [...counts].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
	return ranked[0]?.[0] ?? null;
}

/**
 * "Switch" in Las Vegas and "Switch Datacenters" in Amsterdam are two companies, so names that
 * differ in more than case, accents or legal form need the same Wikidata item or main country.
 */
function isSameOperator(a: Spelling, b: Spelling): boolean {
	const [itemA, itemB] = [mostCommon(a.items), mostCommon(b.items)];
	if (itemA && itemB) {
		return itemA === itemB && (includesWords(a.key, b.key) || includesWords(b.key, a.key));
	}
	return a.key === b.key && mostCommon(a.countries) === mostCommon(b.countries);
}

/** The displayed operator of every site to the one spelling the map and the totals use. */
export function groupOperators(active: Facility[]): Map<string, string> {
	const spellings = new Map<string, Spelling>();
	for (const { operator, operatorQid, country } of active) {
		const text = operator[0]?.value;
		if (!text) continue;
		const name = nameWithoutLegalForm(text) || text;
		const spelling = spellings.get(name) ?? {
			name,
			key: operatorKeys([text], null)[0] ?? name,
			sites: 0,
			written: new Map(),
			items: new Map(),
			countries: new Map()
		};
		spellings.set(name, spelling);
		spelling.sites++;
		add(spelling.written, text);
		add(spelling.countries, country);
		if (operatorQid) add(spelling.items, operatorQid);
	}

	const leaders: Spelling[] = [];
	const shown = new Map<string, string>();
	const ranked = [...spellings.values()].sort(
		(a, b) => b.sites - a.sites || (a.name < b.name ? -1 : 1)
	);
	for (const spelling of ranked) {
		let leader = leaders.find((other) => isSameOperator(other, spelling));
		if (!leader) {
			leader = spelling;
			leaders.push(leader);
		}
		for (const text of spelling.written.keys()) {
			shown.set(text, mostCommon(leader.written) as string);
		}
	}
	return shown;
}
