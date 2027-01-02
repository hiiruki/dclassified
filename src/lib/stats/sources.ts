import type { Facility } from '#lib/data/schema.ts';
import { sourceLabel } from '#lib/record/facts.ts';

interface Claim {
	source: string;
	accessed: string;
}

interface Field {
	key: string;
	label: string;
	claims(facility: Facility): readonly Claim[];
}

const fields: readonly Field[] = [
	{ key: 'name', label: 'Name', claims: (facility) => facility.name },
	{ key: 'operator', label: 'Operator', claims: (facility) => facility.operator },
	{ key: 'address', label: 'Address', claims: (facility) => facility.address },
	{ key: 'city', label: 'City', claims: (facility) => facility.city },
	{ key: 'status', label: 'Status', claims: (facility) => facility.status },
	{
		key: 'location',
		label: 'Location',
		claims: ({ location }) => [{ source: location.source, accessed: location.accessed }]
	},
	{ key: 'capacityMw', label: 'Capacity', claims: (facility) => facility.capacityMw ?? [] },
	{ key: 'yearBuilt', label: 'Year built', claims: (facility) => facility.yearBuilt ?? [] },
	{ key: 'pue', label: 'PUE', claims: (facility) => facility.pue ?? [] },
	{ key: 'tier', label: 'Tier', claims: (facility) => facility.tier ?? [] },
	{
		key: 'technicalSpace',
		label: 'Technical space',
		claims: (facility) => facility.technicalSpace ?? []
	},
	{ key: 'description', label: 'Description', claims: (facility) => facility.description ?? [] },
	{ key: 'website', label: 'Website', claims: (facility) => facility.website },
	{ key: 'security', label: 'Security details', claims: (facility) => facility.security ?? [] },
	{ key: 'photos', label: 'Photos', claims: (facility) => facility.photos ?? [] },
	{
		key: 'certifications',
		label: 'Certifications',
		claims: (facility) => facility.certifications ?? []
	},
	{ key: 'datasheet', label: 'Datasheet', claims: (facility) => facility.datasheet ?? [] },
	{ key: 'utility', label: 'Utility provider', claims: (facility) => facility.utility ?? [] },
	{ key: 'lotSize', label: 'Lot size', claims: (facility) => facility.lotSize ?? [] },
	{ key: 'networks', label: 'Networks', claims: (facility) => facility.networks ?? [] },
	{ key: 'carriers', label: 'Carriers', claims: (facility) => facility.carriers ?? [] },
	{ key: 'ixs', label: 'Internet exchanges', claims: (facility) => facility.ixs ?? [] },
	{ key: 'connectivity', label: 'Connectivity', claims: (facility) => facility.connectivity ?? [] },
	{ key: 'technical', label: 'Technical details', claims: (facility) => facility.technical ?? [] },
	{
		key: 'sustainability',
		label: 'Sustainability',
		claims: (facility) => facility.sustainability ?? []
	},
	{ key: 'conveniences', label: 'Conveniences', claims: (facility) => facility.conveniences ?? [] }
];

interface FamilyDefinition {
	key: string;
	label: string;
	match: (host: string) => boolean;
}

const FAMILIES: readonly FamilyDefinition[] = [
	{
		key: 'osm',
		label: 'OpenStreetMap',
		match: (host) => host === 'openstreetmap.org' || host.endsWith('.openstreetmap.org')
	},
	{
		key: 'wikidata',
		label: 'Wikidata',
		match: (host) => host === 'wikidata.org' || host.endsWith('.wikidata.org')
	},
	{
		key: 'peeringdb',
		label: 'PeeringDB',
		match: (host) => host === 'peeringdb.com' || host.endsWith('.peeringdb.com')
	},
	{
		key: 'datacentermap',
		label: 'Data Center Map',
		match: (host) => host === 'datacentermap.com' || host.endsWith('.datacentermap.com')
	},
	{
		key: 'baxtel',
		label: 'Baxtel',
		match: (host) => host === 'baxtel.com' || host.endsWith('.baxtel.com')
	},
	{
		key: 'datacentreinfo',
		label: 'Data Centre Info',
		match: (host) => host === 'datacentreinfo.com' || host.endsWith('.datacentreinfo.com')
	},
	{
		key: 'registers',
		label: 'Public registers',
		match: (host) => host === 'rechenzentrumsregister.bund.de' || host === 'rvo.nl'
	}
];

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./i, '').toLowerCase();

export const familyOf = (url: string): FamilyDefinition => {
	const host = hostOf(url);
	return (
		FAMILIES.find((family) => family.match(host)) ?? {
			key: 'operators',
			label: "Operators' own pages",
			match: () => true
		}
	);
};

export interface SourceFamilyStat {
	key: string;
	label: string;
	claims: number;
	sites: number;
	fields: number;
	latest: string | null;
}

export interface SourceDomainStat {
	host: string;
	label: string;
	claims: number;
	sites: number;
	latest: string | null;
}

export interface SourceFieldStat {
	key: string;
	label: string;
	sites: number;
	claims: number;
	multiClaimSites: number;
	multiSourceSites: number;
	families: number;
	latest: string | null;
	topSource: string | null;
}

export interface SourceStats {
	generated: string;
	total: number;
	totalClaims: number;
	fieldsTracked: number;
	families: SourceFamilyStat[];
	domains: SourceDomainStat[];
	fields: SourceFieldStat[];
	domainCount: number;
	multiClaimSites: number;
}

const later = (a: string | null, b: string) => (a === null || b > a ? b : a);

export function summarizeSources(facilities: Facility[], generated: string): SourceStats {
	const families = new Map<
		string,
		{
			key: string;
			label: string;
			claims: number;
			sites: Set<number>;
			fields: Set<string>;
			latest: string | null;
		}
	>();
	const domains = new Map<
		string,
		{ host: string; label: string; claims: number; sites: Set<number>; latest: string | null }
	>();
	const fieldsOut: SourceFieldStat[] = [];
	const multiClaimSites = new Set<number>();
	let totalClaims = 0;

	for (const field of fields) {
		let claimsCount = 0;
		let sitesCount = 0;
		let multiClaim = 0;
		let multiSource = 0;
		let latest: string | null = null;
		const fieldFamilies = new Set<string>();
		const familyClaims = new Map<string, number>();

		for (const facility of facilities) {
			const claims = field.claims(facility).filter((claim) => claim.source);
			if (claims.length === 0) continue;
			sitesCount++;
			claimsCount += claims.length;
			if (claims.length > 1) {
				multiClaim++;
				multiClaimSites.add(facility.id);
			}
			const distinctSources = new Set(claims.map(({ source }) => source));
			if (distinctSources.size > 1) multiSource++;
			for (const claim of claims) {
				const family = familyOf(claim.source);
				const host = hostOf(claim.source);
				latest = later(latest, claim.accessed);
				const familyEntry = families.get(family.key) ?? {
					key: family.key,
					label: family.label,
					claims: 0,
					sites: new Set<number>(),
					fields: new Set<string>(),
					latest: null
				};
				familyEntry.claims++;
				familyEntry.sites.add(facility.id);
				familyEntry.fields.add(field.key);
				familyEntry.latest = later(familyEntry.latest, claim.accessed);
				families.set(family.key, familyEntry);
				const domainEntry = domains.get(host) ?? {
					host,
					label: sourceLabel(`https://${host}`),
					claims: 0,
					sites: new Set<number>(),
					latest: null
				};
				domainEntry.claims++;
				domainEntry.sites.add(facility.id);
				domainEntry.latest = later(domainEntry.latest, claim.accessed);
				domains.set(host, domainEntry);
				fieldFamilies.add(family.key);
				familyClaims.set(family.label, (familyClaims.get(family.label) ?? 0) + 1);
			}
		}
		if (sitesCount === 0) continue;
		totalClaims += claimsCount;
		fieldsOut.push({
			key: field.key,
			label: field.label,
			sites: sitesCount,
			claims: claimsCount,
			multiClaimSites: multiClaim,
			multiSourceSites: multiSource,
			families: fieldFamilies.size,
			latest,
			topSource:
				[...familyClaims].toSorted(
					([aLabel, a], [bLabel, b]) => b - a || aLabel.localeCompare(bLabel)
				)[0]?.[0] ?? null
		});
	}

	return {
		generated,
		total: facilities.length,
		totalClaims,
		fieldsTracked: fieldsOut.length,
		families: [...families.values()]
			.map((entry) => ({
				key: entry.key,
				label: entry.label,
				claims: entry.claims,
				sites: entry.sites.size,
				fields: entry.fields.size,
				latest: entry.latest
			}))
			.toSorted((a, b) => b.claims - a.claims || a.label.localeCompare(b.label)),
		domains: [...domains.values()]
			.map((entry) => ({
				host: entry.host,
				label: entry.label,
				claims: entry.claims,
				sites: entry.sites.size,
				latest: entry.latest
			}))
			.toSorted((a, b) => b.claims - a.claims || a.host.localeCompare(b.host)),
		fields: fieldsOut,
		domainCount: domains.size,
		multiClaimSites: multiClaimSites.size
	};
}
