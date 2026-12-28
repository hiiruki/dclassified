import type { LogoFile, Logos } from '../src/lib/data/schema.ts';
import { coreWords, nameWithoutLegalForm, words } from './identity.ts';

interface Candidate {
	entry: LogoFile['entries'][number];
	full: string[];
	core: string[];
}

const hasAll = (small: string[], big: string[]) => {
	const set = new Set(big);
	return small.length > 0 && small.every((word) => set.has(word));
};

/** 0: same name, 1: same brand words, 2: one brand contained in the other. */
function score(operator: { full: string[]; core: string[] }, entry: Candidate): number | null {
	if (operator.full.join(' ') === entry.full.join(' ')) return 0;
	const [a, b] = [operator.core, entry.core];
	if (a.length === 0 || b.length === 0) return null;
	if (a.join(' ') === b.join(' ')) return 1;
	const [small, big] = a.length <= b.length ? [a, b] : [b, a];
	if (!hasAll(small, big) || big.length - small.length > 2) return null;
	// A one-word brand only counts at the front of the longer name: NTT for NTT Global, not
	// Internet for an operator whose name merely contains the word.
	if (small.length === 1 && small[0] !== big[0]) return null;
	return 2;
}

/**
 * Ties a directory's provider logos to the operators the site shows. Names are compared after
 * legal forms, so "Equinix, Inc." and "Equinix" are one operator, while a common word in two
 * unrelated names does not make them one.
 */
export function matchLogos(operators: string[], file: LogoFile | null): Logos {
	if (!file) return {};
	const entries: Candidate[] = file.entries.map((entry) => ({
		entry,
		full: words(nameWithoutLegalForm(entry.name)),
		core: coreWords(entry.name)
	}));
	const logos: Logos = {};
	for (const operator of operators) {
		const own = { full: words(nameWithoutLegalForm(operator)), core: coreWords(operator) };
		if (own.full.length === 0) continue;
		let best: { entry: Candidate; rank: number } | null = null;
		for (const entry of entries) {
			const rank = score(own, entry);
			if (rank === null) continue;
			if (
				!best ||
				rank < best.rank ||
				(rank === best.rank &&
					(entry.core.length > best.entry.core.length ||
						(entry.core.length === best.entry.core.length &&
							entry.entry.key < best.entry.entry.key)))
			) {
				best = { entry, rank };
			}
		}
		if (best) logos[operator] = { path: best.entry.entry.path, source: best.entry.entry.page };
	}
	return logos;
}
