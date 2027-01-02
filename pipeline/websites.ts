import type { Facility, OperatorWebsites } from '../src/lib/data/schema.ts';
import { cleanUrl } from './normalize.ts';
import { groupOperators } from './operators.ts';

/**
 * Gives a site with no website the official website of its operator, when one is known.
 * Existing website claims stay untouched and in front.
 */
export function attachOperatorWebsites(active: Facility[], data?: OperatorWebsites): number {
	if (!data?.entries.length) return 0;
	const global = new Map<string, OperatorWebsites['entries'][number]>();
	const local = new Map<string, OperatorWebsites['entries'][number]>();
	for (const entry of data.entries) {
		if (entry.country) local.set(`${entry.operator}\0${entry.country}`, entry);
		else global.set(entry.operator, entry);
	}
	const shown = groupOperators(active);
	let filled = 0;
	for (const facility of active) {
		if (facility.website.length > 0) continue;
		const operator = facility.operator[0]?.value;
		const canonical = operator ? shown.get(operator) : undefined;
		const entry = canonical
			? (local.get(`${canonical}\0${facility.country}`) ?? global.get(canonical))
			: undefined;
		if (!entry) continue;
		const website = cleanUrl(entry.website);
		const source = cleanUrl(entry.source);
		if (!website || !source) continue;
		facility.website = [{ value: website, source, accessed: entry.accessed }];
		filled++;
	}
	return filled;
}
