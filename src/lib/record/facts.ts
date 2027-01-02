import { countryName, STATUS_LABEL } from '#lib/data/labels.ts';
import { type Facility, PRECISIONS, type Precision, type Status } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import { count } from '#lib/hud/count.ts';

const PRECISION_TEXT: Record<Precision, string> = {
	building: 'Exact building',
	address: 'Exact site, no building outline',
	city: 'City only, exact position unknown',
	country: 'Country only, city unknown'
};

/** Null for a place that is known exactly. */
export function vagueness(precision: Precision): string | null {
	if (precision === 'city') return 'City-level location. Exact building not published.';
	if (precision === 'country') return 'Country-level location. City not published.';
	return null;
}

/** How a list of sites at one point is introduced. The vaguest of them decides. */
export function sharedPoint(sites: Site[]): { heading: string; vague: boolean } {
	const has = (level: Precision) => sites.some(({ precision }) => precision === level);
	const level = PRECISIONS.findLast(has) ?? 'country';
	const where = {
		building: 'in one building',
		address: 'at one address',
		city: 'at one city point',
		country: 'at one country point'
	}[level];
	const country = sites[0] ? `, ${countryName(sites[0].country)}` : '';
	return {
		heading: `${sites.length} sites ${where}${country}`,
		vague: vagueness(level) !== null
	};
}

/** A vague location has a point on the map too, but it is not the site's. */
export function pointLabel(precision: Precision, source?: string) {
	if (!vagueness(precision)) return 'Coordinates';
	// OpenStreetMap maps sites, not areas: a vague point from there is where a mapper guessed.
	return source && sourceLabel(source) === 'OpenStreetMap' ? 'Rough point' : 'Area center';
}

/** Decimals shown: about 1 m for a known place, 1 km for a city, 10 km for a country. */
const DECIMALS: Record<Precision, number> = { building: 5, address: 5, city: 2, country: 1 };

export function coordinates([lon, lat]: Site['position'], precision: Precision) {
	const round = (value: number) => Number(value.toFixed(DECIMALS[precision]));
	const [y, x] = [round(lat), round(lon)];
	return {
		// Breaks between the two numbers only.
		text: `${Math.abs(y)}°\u00a0${y < 0 ? 'S' : 'N'}, ${Math.abs(x)}°\u00a0${x < 0 ? 'W' : 'E'}`,
		/** Latitude first, as map searches expect it. */
		decimal: `${y}, ${x}`
	};
}

/** A web address without the parts that every address has. */
export const shortUrl = (url: string): string =>
	url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

const SOURCE_NAMES: Record<string, string> = {
	'openstreetmap.org': 'OpenStreetMap',
	'wikidata.org': 'Wikidata',
	'peeringdb.com': 'PeeringDB',
	'datacentermap.com': 'Data Center Map',
	'baxtel.com': 'Baxtel',
	'datacentreinfo.com': 'Data Centre Info',
	'datacenters.com': 'Datacenters.com',
	'rechenzentrumsregister.bund.de': 'German data center register',
	'rvo.nl': 'Netherlands Enterprise Agency'
};

export function sourceLabel(url: string): string {
	const host = new URL(url).hostname.replace(/^www\./, '');
	return SOURCE_NAMES[host] ?? host;
}

const OSM = 'https://www.openstreetmap.org/';

/** The mapped element, else the exact position. Null when neither is known. */
export function osmLink({ location, refs }: Pick<Facility, 'location' | 'refs'>): string | null {
	const elements = refs
		.filter((ref) => ref.startsWith('osm:'))
		.map((ref) => OSM + ref.slice('osm:'.length));
	// Of several elements, the one the position comes from. The position can also come from an
	// element that is not the site, such as an address point.
	const element = elements.find((url) => url === location.source) ?? elements[0];
	if (element) return element;
	if (vagueness(location.precision)) return null;
	const [lon, lat] = location.position;
	return `${OSM}?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}`;
}

export interface Citation {
	url: string;
	accessed: string;
}

interface Claim {
	text: string;
	/** Only a website is a link itself. */
	href?: string;
	/** Local mirror path for a linked document. */
	mirror?: string;
	/** The values when a fact is a list, so a page can show one line each. */
	items?: string[];
	sources: Citation[];
}
export interface Fact extends Claim {
	label: string;
	/** What other sources say instead. */
	others: Claim[];
}
/** `loading`: only the record knows. `none`: no source publishes it. */
export type Row = Fact | { label: string; missing: 'loading' | 'none' };

/** Every row in reading order. Without the record, those the site index can fill. */
export function facts(
	site: Site,
	record: Facility | null,
	mirrors: Record<string, string> = {}
): Row[] {
	function row<T>(
		label: string,
		claims: { value: T; source: string; accessed: string }[] | undefined,
		show: (value: T, source?: string) => Omit<Claim, 'sources'>,
		known?: T | null
	): Row {
		if (!claims) {
			if (known === undefined) return { label, missing: 'loading' };
			return known === null
				? { label, missing: 'none' }
				: { label, ...show(known), sources: [], others: [] };
		}
		// Claims that read the same are one claim with several sources.
		const byText = new Map<string, Claim>();
		for (const { value, source, accessed } of claims) {
			const claim = { ...show(value, source), sources: [{ url: source, accessed }] };
			const same = byText.get(claim.text);
			if (!same) byText.set(claim.text, claim);
			else if (!same.sources.some(({ url }) => url === source)) {
				same.sources.push({ url: source, accessed });
			}
		}
		const [shown, ...others] = byText.values();
		return shown ? { label, ...shown, others } : { label, missing: 'none' };
	}
	const text = (value: string) => ({ text: value });
	const list = (value: string[]) => ({ text: value.join('; '), items: value });
	// A mapper marks what is planned or being built. That a site operates is only the lack of that.
	const status = (value: Status, source?: string) =>
		value === 'operating' && source && sourceLabel(source) === 'OpenStreetMap'
			? text('Operating, as far as mapped')
			: text(STATUS_LABEL[value]);
	/** Follows from the position, so it has the same source. */
	const located = (
		label: string,
		value: string,
		source: { source: string; accessed: string } | null | undefined = record?.location
	): Row => ({
		label,
		text: value,
		sources: source ? [{ url: source.source, accessed: source.accessed }] : [],
		others: []
	});
	// The page behind the point of an area describes the area. That the site is somewhere in it is
	// what the source of its city or name says.
	const placed = vagueness(site.precision) ? (record?.city[0] ?? record?.name[0]) : undefined;

	/** Only the rows a record has something for. */
	const extra = <T>(
		label: string,
		claims: { value: T; source: string; accessed: string }[] | undefined,
		show: (value: T, source?: string) => Omit<Claim, 'sources'>
	): Row[] => (claims?.length ? [row(label, claims, show)] : []);

	return [
		row('Name', record?.name, text, site.name),
		row('Operator', record?.operator, text, site.operator),
		row('Address', record?.address, text),
		row('City', record?.city, text),
		located('Country', countryName(site.country)),
		row('Status', record?.status, status, site.status),
		located(
			pointLabel(site.precision, record?.location.source),
			coordinates(site.position, site.precision).text
		),
		located('Precision', PRECISION_TEXT[site.precision], placed ?? record?.location),
		row('Capacity', record?.capacityMw, (value) => ({ text: `${count(value)} MW` })),
		...extra('Year built', record?.yearBuilt, (value) => ({ text: String(value) })),
		...extra('PUE', record?.pue, (value) => ({ text: String(value) })),
		...extra('Tier', record?.tier, text),
		...extra('Technical space', record?.technicalSpace, text),
		...extra('Utility provider', record?.utility, text),
		...extra('Lot size', record?.lotSize, text),
		...extra('Networks', record?.networks, (value) => ({ text: count(value) })),
		...extra('Carriers', record?.carriers, (value) => ({ text: count(value) })),
		...extra('Internet exchanges', record?.ixs, (value) => ({ text: count(value) })),
		...extra('Certifications', record?.certifications, list),
		...extra('Connectivity', record?.connectivity, list),
		...extra('Technical details', record?.technical, list),
		...extra('Sustainability', record?.sustainability, list),
		...extra('Conveniences', record?.conveniences, list),
		...extra('Security', record?.security, list),
		row('Website', record?.website, (value) => ({ text: shortUrl(value), href: value })),
		...extra('Datasheet', record?.datasheet, (value) => {
			const mirror = mirrors[value];
			return { text: shortUrl(value), href: value, ...(mirror ? { mirror } : {}) };
		}),
		...extra('Description', record?.description, text),
		record
			? { label: 'Last checked', text: record.checked, sources: [], others: [] }
			: { label: 'Last checked', missing: 'loading' }
	];
}

/** Every distinct source a record cites, for the source list of its page. */
export function recordSources(record: Facility): string[] {
	const sources = new Set<string>();
	const add = (claims?: { source: string }[]) => {
		for (const claim of claims ?? []) sources.add(claim.source);
	};
	add(record.name);
	add(record.operator);
	add(record.address);
	add(record.city);
	add(record.status);
	add(record.capacityMw);
	add(record.website);
	add(record.description);
	add(record.yearBuilt);
	add(record.pue);
	add(record.utility);
	add(record.lotSize);
	add(record.networks);
	add(record.carriers);
	add(record.ixs);
	add(record.photos);
	add(record.tier);
	add(record.technicalSpace);
	add(record.certifications);
	add(record.connectivity);
	add(record.technical);
	add(record.sustainability);
	add(record.conveniences);
	add(record.security);
	add(record.datasheet);
	sources.add(record.location.source);
	return [...sources].sort();
}
