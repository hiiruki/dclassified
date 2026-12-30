import type { Site } from '#lib/data/sites.ts';
import { distanceMeters } from '#lib/facility/nearby.ts';

export const MAX_COMPARE = 4;

/** Query tokens in order, without duplicates or more than four. */
export function parseCompareTokens(value: string | null): string[] {
	return [
		...new Set(
			(value ?? '')
				.split(',')
				.map((token) => token.trim())
				.filter(Boolean)
		)
	].slice(0, MAX_COMPARE);
}

export function compareSiteId(token: string, slugs: Record<string, number> | null): number | null {
	if (/^\d+$/.test(token)) {
		const id = Number(token);
		return id > 0 ? id : null;
	}
	const id = slugs?.[token];
	return typeof id === 'number' ? id : null;
}

/** Resolve IDs or slugs in query order, ignoring tokens that are unknown or now removed. */
export function resolveCompareSites(
	sites: Site[],
	tokens: string[],
	slugs: Record<string, number> | null = null
): Site[] {
	const byId = new Map(sites.map((site) => [site.id, site]));
	const found: Site[] = [];
	const seen = new Set<number>();
	for (const token of tokens) {
		const id = compareSiteId(token, slugs);
		const site = id === null ? undefined : byId.get(id);
		if (!site || seen.has(site.id)) continue;
		seen.add(site.id);
		found.push(site);
	}
	return found;
}

export interface ComparePair {
	a: Site;
	b: Site;
	meters: number;
}

export function comparePairs(sites: Site[]): ComparePair[] {
	const pairs: ComparePair[] = [];
	for (let i = 0; i < sites.length; i++) {
		for (let j = i + 1; j < sites.length; j++) {
			const a = sites[i];
			const b = sites[j];
			if (!a || !b) continue;
			pairs.push({ a, b, meters: distanceMeters(a.position, b.position) });
		}
	}
	return pairs;
}
