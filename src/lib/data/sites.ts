import { PRECISIONS, type Precision, type SiteIndex, STATUSES, type Status } from './schema.ts';

export interface Site {
	id: number;
	name: string | null;
	operator: string | null;
	/** ISO 3166-1 alpha-2 */
	country: string;
	status: Status;
	precision: Precision;
	position: [lon: number, lat: number];
}

export function decodeSites(index: SiteIndex): Site[] {
	return index.sites.map(([id, name, operator, country, status, precision, lon, lat]) => ({
		id,
		name,
		operator: index.operators[operator] ?? null,
		country: index.countries[country] as string,
		status: STATUSES[status] as Status,
		precision: PRECISIONS[precision] as Precision,
		position: [lon, lat]
	}));
}

export async function loadSites(url: string): Promise<Site[]> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Site index: HTTP ${response.status}`);
	return decodeSites(await response.json());
}
