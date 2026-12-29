import { countryName } from '#lib/data/labels.ts';
import type { Site } from '#lib/data/sites.ts';

const HEADER = [
	'id',
	'name',
	'operator',
	'city',
	'country',
	'country_name',
	'status',
	'precision',
	'latitude',
	'longitude',
	'capacity_mw',
	'pue',
	'year_built',
	'tier',
	'security_facts'
];

const cell = (value: string | number | null | undefined): string => {
	const text = value === null || value === undefined ? '' : String(value);
	return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

export function toCsv(sites: Site[]): string {
	const rows = sites.map((site) =>
		[
			site.id,
			site.name,
			site.operator,
			site.city,
			site.country,
			countryName(site.country),
			site.status,
			site.precision,
			site.position[1],
			site.position[0],
			site.capacityMw,
			site.pue,
			site.yearBuilt,
			site.tier,
			site.securityCount
		]
			.map(cell)
			.join(',')
	);
	return `${HEADER.join(',')}\n${rows.join('\n')}\n`;
}

export function toGeoJson(sites: Site[]) {
	return {
		type: 'FeatureCollection' as const,
		features: sites.map((site) => ({
			type: 'Feature' as const,
			id: site.id,
			geometry: {
				type: 'Point' as const,
				coordinates: site.position
			},
			properties: {
				id: site.id,
				name: site.name,
				operator: site.operator,
				city: site.city,
				country: site.country,
				status: site.status,
				precision: site.precision,
				capacityMw: site.capacityMw ?? null,
				pue: site.pue ?? null,
				yearBuilt: site.yearBuilt ?? null,
				tier: site.tier ?? null,
				securityFacts: site.securityCount ?? null
			}
		}))
	};
}
