import type { Facility, IdMap } from '../src/lib/data/schema.ts';
import { isPlaceholderOperator } from './directories.ts';
import type { Draft } from './normalize.ts';

type Entry = IdMap[number];

/** What Unicode decomposition does not turn into ASCII. */
const LETTERS: Record<string, string> = {
	...{ ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i', ħ: 'h' },
	...{ а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k' },
	...{ л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh' },
	...{ ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' },
	...{ є: 'ye', і: 'i', ґ: 'g', ђ: 'dj', ј: 'j', љ: 'lj', њ: 'nj', ћ: 'c', џ: 'dz' }
};
const MAX_SLUG = 60;

export function slugify(text: string): string {
	const slug = [...text.toLowerCase().normalize('NFC')]
		.map((letter) => LETTERS[letter] ?? letter)
		.join('')
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.slice(0, MAX_SLUG)
		.replace(/^-+|-+$/g, '');
	// A script without a transliteration leaves stray digits or nothing, which names no one.
	return /[a-z]/.test(slug) && slug.length > 1 ? slug : '';
}

function slugFor({ name, operator }: Draft, id: number): string {
	const readable = [...name, ...operator].map(({ value }) => slugify(value)).find(Boolean);
	return `${readable ?? 'data-center'}-${id}`;
}

/**
 * Gives every site its permanent ID and slug. Known sites are matched by any shared source ref,
 * new ones get the next number in the order they arrive. Entries are never deleted.
 */
export function assignIds(sites: Draft[], previous: IdMap, today: string) {
	const siteByRef = new Map(sites.flatMap((site) => site.refs.map((ref) => [ref, site] as const)));

	// The refs an entry started with come first, so a site split in two leaves the ID with the
	// original half.
	const siteOf = (entry: Entry) =>
		entry.refs.map((ref) => siteByRef.get(ref)).find((site) => site !== undefined);
	// Of several entries for one site the lowest in use stays, or the lowest removed one returns.
	const bySite = new Map<Draft, Entry>();
	const byPreference = previous.toSorted(
		(a, b) => Number(a.removed !== null) - Number(b.removed !== null) || a.id - b.id
	);
	for (const entry of byPreference) {
		const site = siteOf(entry);
		if (site && !bySite.has(site)) bySite.set(site, entry);
	}

	let next = previous.reduce((max, { id }) => Math.max(max, id), 0) + 1;
	const facilities: Facility[] = [];
	const current = new Map<number, Entry>();
	const idOf = new Map<Draft, number>();
	for (const site of sites) {
		const known = bySite.get(site);
		const id = known?.id ?? next++;
		const slug = known?.slug ?? slugFor(site, id);
		// A ref that moved to another site no longer leads here.
		const kept = (known?.refs ?? []).filter((ref) => (siteByRef.get(ref) ?? site) === site);
		const refs = [...new Set([...kept, ...site.refs])];
		current.set(id, { id, slug, refs, removed: null, mergedInto: null });
		idOf.set(site, id);
		facilities.push({ id, slug, ...site });
	}
	const gone = previous
		.filter(({ id }) => !current.has(id))
		.map((entry) => {
			const site = siteOf(entry);
			const mergedInto = (site && idOf.get(site)) ?? entry.mergedInto;
			return { ...entry, removed: entry.removed ?? today, mergedInto };
		});
	// Sites merge more than once. Every entry points at the last one, so nobody follows a chain.
	const mergedInto = new Map(gone.map((entry) => [entry.id, entry.mergedInto]));
	for (const entry of gone) {
		for (let id = entry.mergedInto; id !== null; id = mergedInto.get(id) ?? null) {
			entry.mergedInto = id;
		}
	}
	return {
		facilities: facilities.sort((a, b) => a.id - b.id),
		ids: [...current.values(), ...gone].sort((a, b) => a.id - b.id),
		gone
	};
}

/**
 * The last known record of every site that left, taken from the previous export. A site that was
 * withheld after it had left has none any more, also when it is no longer withheld. No source is
 * read for it again, so a placeholder recognised since then is dropped here.
 */
export function keepRemoved(
	gone: IdMap,
	previous: { ids: IdMap; details: Map<number, Facility> }
): Facility[] {
	const wasActive = new Set(previous.ids.filter(({ removed }) => !removed).map(({ id }) => id));
	return gone.flatMap(({ id, removed }) => {
		const last = previous.details.get(id);
		if (last) {
			const operator = last.operator.filter(({ value }) => !isPlaceholderOperator(value));
			return [{ ...last, operator, removed }];
		}
		if (!wasActive.has(id)) return [];
		throw new Error(`Site ${id} is in data/ids.json but has no last known record`);
	});
}
