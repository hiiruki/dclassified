import type { Dataset, Site } from '#lib/data/sites.ts';
import { type Bounds, writeBounds } from './bounds.ts';
import { type Filter, NO_FILTER, readFilter, writeFilter } from './filter.ts';
import { formatHash, hashParams, replaceHash } from './hash.ts';

/** What the address says beside the camera, which the map keeps in `map`. */
export interface Link {
	/** ID of the selected site */
	lock: number | null;
	filter: Filter;
}

export function readLink(): Link {
	const params = hashParams();
	const id = Number(params.get('lock'));
	return { lock: Number.isInteger(id) && id > 0 ? id : null, filter: readFilter(params) };
}

function write(params: URLSearchParams, { lock, filter }: Link) {
	if (lock === null) params.delete('lock');
	else params.set('lock', String(lock));
	writeFilter(params, filter);
	return params;
}

export const writeLink = (link: Link): void => replaceHash(write(hashParams(), link));

/** What a link means in the data of today. */
export interface Resolved {
	/** Without an operator or a country nobody could see or change, because no site has it. */
	filter: Filter;
	/** The site, or the one it was merged into. */
	site: Site | null;
	/** What of the link could not be followed. */
	problem: { headline: string; detail: string } | null;
}

export function resolveLink({ sites, retired }: Dataset, { lock, filter }: Link): Resolved {
	const known = (part: 'operator' | 'country') =>
		sites.some((site) => site[part] === filter[part]) ? filter[part] : null;
	const operator = known('operator');
	const country = known('country');
	const gone = lock === null ? undefined : retired.get(lock);
	const id = gone ? gone.mergedInto : lock;
	const site = sites.find((candidate) => candidate.id === id) ?? null;
	let problem: Resolved['problem'] = null;
	if (operator !== filter.operator || country !== filter.country) {
		const [part, value] =
			operator === filter.operator ? ['country', filter.country] : ['operator', filter.operator];
		problem = {
			headline: 'Filter not applied.',
			detail: `The link names the ${part} “${value}”, which no site has.`
		};
	}
	if (lock !== null && !site) {
		problem = gone
			? {
					headline: 'Site no longer listed.',
					detail: `Site ${lock} left the list on ${gone.date}.`
				}
			: {
					headline: 'Site not found.',
					detail: `The link names site ${lock}, which is not on record.`
				};
	}
	return {
		filter: { ...filter, operator, country },
		site,
		problem
	};
}

/** The same state on another page, which has no camera: `/list` and `/` understand each other. */
export const linkTo = (
	path: string,
	{
		lock = null,
		filter = NO_FILTER,
		bounds = null,
		camera = null,
		flat = false
	}: Partial<Link> & { bounds?: Bounds | null; camera?: string | null; flat?: boolean }
): string => {
	const params = write(new URLSearchParams(), { lock, filter });
	writeBounds(params, bounds);
	if (camera) params.set('map', camera);
	if (flat) params.set('flat', '1');
	return path + formatHash(params);
};
