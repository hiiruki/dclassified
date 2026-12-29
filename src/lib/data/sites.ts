import {
	PRECISIONS,
	type Precision,
	type SiteIndex,
	type SiteProfile,
	STATUSES,
	type Status
} from './schema.ts';

export interface Site {
	id: number;
	name: string | null;
	operator: string | null;
	city: string | null;
	/** ISO 3166-1 alpha-2 */
	country: string;
	status: Status;
	precision: Precision;
	position: [lon: number, lat: number];
	/** Filterable facts, when the profile file was loaded. */
	capacityMw?: number | null;
	pue?: number | null;
	yearBuilt?: number | null;
	tier?: string | null;
	securityCount?: number | null;
}

/** What to call a site: 1 in 9 has neither a name nor an operator on public record. */
export const siteTitle = ({ name, operator }: Pick<Site, 'name' | 'operator'>): string =>
	name ?? operator ?? 'Unnamed site';

export function decodeSites(index: SiteIndex, profile?: SiteProfile): Site[] {
	const extra = new Map(
		profile?.map(([id, capacityMw, pue, yearBuilt, tier, securityCount]) => [
			id,
			{ capacityMw, pue, yearBuilt, tier, securityCount }
		]) ?? []
	);
	return index.sites.map(([id, name, operator, country, status, precision, lon, lat, city]) => ({
		id,
		name,
		operator: index.operators[operator] ?? null,
		city: index.cities[city] ?? null,
		country: index.countries[country] as string,
		status: STATUSES[status] as Status,
		precision: PRECISIONS[precision] as Precision,
		position: [lon, lat],
		...extra.get(id)
	}));
}

export interface Dataset {
	sites: Site[];
	/** IDs of old links: where the site went, or null when it left every source. */
	retired: Map<number, { mergedInto: number | null; date: string }>;
}

export async function loadDataset(url: string): Promise<Dataset> {
	const base = new URL(url, typeof location === 'undefined' ? 'http://localhost/' : location.href);
	const [response, profile] = await Promise.all([
		fetch(base),
		fetch(new URL('profile.json', base)).then((reply) => (reply.ok ? reply.json() : null))
	]);
	if (!response.ok) throw new Error(`Site index: HTTP ${response.status}`);
	const index: SiteIndex = await response.json();
	return {
		sites: decodeSites(index, (profile as SiteProfile | null) ?? undefined),
		retired: new Map(index.retired.map(([id, mergedInto, date]) => [id, { mergedInto, date }]))
	};
}
