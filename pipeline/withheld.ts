import type { IdMap, Withheld } from '../src/lib/data/schema.ts';
import { compareRefs, type Review } from './dedupe.ts';
import type { Draft } from './normalize.ts';

/** Every ref that shares a site with one of the given, now or in an earlier run. */
function spread(refs: Iterable<string>, groups: string[][]): Set<string> {
	const reached = new Set(refs);
	for (let size = -1; size !== reached.size; ) {
		size = reached.size;
		for (const group of groups) {
			if (group.some((ref) => reached.has(ref))) for (const ref of group) reached.add(ref);
		}
	}
	return reached;
}

/**
 * Takes withheld sites out after the sources were matched. Leaving the element out before would
 * publish the same site again from its other source.
 */
export function withhold(
	withheld: Withheld,
	{ sites, reviews }: { sites: Draft[]; reviews: Review[] },
	ids: IdMap
) {
	const refs = spread(
		withheld.map(({ ref }) => ref),
		[...sites, ...ids].map((group) => group.refs)
	);
	const isHeld = (group: { refs: string[] }) => group.refs.some((ref) => refs.has(ref));
	const held = sites.filter(isHeld);
	return {
		sites: sites.filter((site) => !isHeld(site)),
		reviews: reviews.filter(({ a, b }) => !refs.has(a) && !refs.has(b)),
		/** Uncertain pairs of which one half stays published. A person has to look at them. */
		twins: reviews
			.filter(({ a, b }) => refs.has(a) !== refs.has(b))
			.map(({ a, b }) => (refs.has(a) ? { ref: a, twin: b } : { ref: b, twin: a })),
		// An entry remembers every source found for it, so one of them stays out when the other is gone.
		ids: ids.map((entry) => {
			const found = held.filter((site) => site.refs.some((ref) => entry.refs.includes(ref)));
			return { ...entry, refs: [...new Set([entry, ...found].flatMap((group) => group.refs))] };
		}),
		heldIds: new Set(ids.filter(isHeld).map(({ id }) => id)),
		refs: [...refs].sort(compareRefs)
	};
}
