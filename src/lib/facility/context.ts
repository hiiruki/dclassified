import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { operatorSlug } from '#lib/data/operator.ts';
import {
	type ChangeEntry,
	ChangeLogSchema,
	DatasheetArchiveSchema,
	type Logos,
	LogosSchema,
	SiteIndexSchema
} from '#lib/data/schema.ts';
import { decodeSites } from '#lib/data/sites.ts';
import { campusBySite } from './campus.ts';
import { cityKey, cityPages } from './city.ts';
import { type ImageSize, imageSizes } from './image-sizes.ts';
import { type Neighbor, nearbyMap } from './nearby.ts';
import { type FacilityPage, facilityPages, isIndexed } from './records.ts';
import { heading, title } from './words.ts';

/** What the page of a site needs to know about the others. */
export interface PageContext {
	heading: string;
	/** No two pages share it. */
	title: string;
	/** Search engines may list it. */
	indexed: boolean;
	/** As the filter knows it. Null where it would find no other site. */
	operator: { name: string; sites: number; slug: string } | null;
	/** The operator's logo, when a directory has one. */
	logo: (Logos[string] & { width?: number; height?: number }) | null;
	/** Dimensions of the photos on this page, by path. */
	photoSizes: Record<string, ImageSize>;
	country: { code: string; sites: number } | null;
	/** The site this one was merged into. */
	merged: { slug: string; heading: string } | null;
	/** Other sites at this address, in this building or within 500 m. */
	nearby: Neighbor[];
	/** The exact-address or same-building group this site belongs to. */
	campus: { slug: string; sites: number } | null;
	/** Its city page, when a city is on record. */
	city: { name: string; slug: string; sites: number; country: string } | null;
	/** Recorded changes for this site, newest first. */
	changes: ChangeEntry[];
	/** Local R2 mirror paths for this site's datasheet URLs. */
	datasheets: Record<string, string>;
}

const WITHHELD = 'Record withheld';
const pageHeading = ({ facility }: FacilityPage) => (facility ? heading(facility) : WITHHELD);
const pageTitle = ({ facility }: FacilityPage) => (facility ? title(facility) : WITHHELD);

const tally = <T>(values: Iterable<T>): Map<T, number> => {
	const counts = new Map<T, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return counts;
};

async function read() {
	const pages = await facilityPages();
	const index = JSON.parse(await readFile('static/data/index.json', 'utf8'));
	const sites = decodeSites(v.parse(SiteIndexSchema, index));
	const logos = v.parse(
		LogosSchema,
		JSON.parse(await readFile('static/data/logos.json', 'utf8').catch(() => '{}'))
	);
	const changeLog = v.parse(
		ChangeLogSchema,
		JSON.parse(await readFile('static/data/changes.json', 'utf8').catch(() => '[]'))
	);
	const datasheetArchive = v.parse(
		DatasheetArchiveSchema,
		JSON.parse(await readFile('data/datasheets.json', 'utf8'))
	);
	const datasheetMirrors = new Map(
		datasheetArchive.entries.flatMap((entry) =>
			entry.status === 'downloaded' && entry.file ? [[entry.url, entry.file] as const] : []
		)
	);
	const changes = new Map<number, ChangeEntry[]>();
	for (const change of changeLog) {
		if (change.id === undefined) continue;
		const list = changes.get(change.id);
		if (list) list.push(change);
		else changes.set(change.id, [change]);
	}
	return {
		pages,
		titles: tally(Array.from(pages.values(), pageTitle)),
		operatorOf: new Map(sites.map(({ id, operator }) => [id, operator])),
		cityOf: new Map(sites.map(({ id, city }) => [id, city])),
		operators: tally(sites.map(({ operator }) => operator)),
		countries: tally(sites.map(({ country }) => country)),
		logos,
		imageSizes: await imageSizes(),
		nearby: nearbyMap(
			[...pages.values()].flatMap(({ removed, facility }) =>
				removed === null && facility ? [facility] : []
			)
		),
		campus: await campusBySite(),
		cities: new Map(
			[...(await cityPages()).values()].map((page) => [cityKey(page.country, page.name), page])
		),
		changes,
		datasheetMirrors
	};
}

let known: ReturnType<typeof read> | undefined;

/** Build time only, like the pages themselves. */
export async function pageContext(page: FacilityPage): Promise<PageContext> {
	known ??= read();
	const {
		pages,
		titles,
		operatorOf,
		cityOf,
		operators,
		countries,
		logos,
		imageSizes,
		nearby,
		campus,
		cities,
		changes,
		datasheetMirrors
	} = await known;
	const { id, removed, facility, mergedInto } = page;
	/** A removed site is not in the list itself, so one other is enough. */
	const others = removed ? 1 : 2;

	const text = pageTitle(page);
	// The map can spell an operator differently from the record.
	const operator = operatorOf.get(id) ?? facility?.operator[0]?.value;
	const ofOperator = (operator && operators.get(operator)) || 0;
	const inCountry = (facility && countries.get(facility.country)) || 0;
	const target = mergedInto && pages.get(mergedInto);
	const baseLogo = operator && facility ? (logos[operator] ?? null) : null;
	const logoSize = baseLogo ? imageSizes[baseLogo.path] : undefined;
	const logo =
		baseLogo && logoSize ? { ...baseLogo, width: logoSize[0], height: logoSize[1] } : baseLogo;
	const photoSizes: Record<string, ImageSize> = {};
	for (const { value } of facility?.photos ?? []) {
		const size = imageSizes[value];
		if (size) photoSizes[value] = size;
	}
	return {
		heading: pageHeading(page),
		indexed: isIndexed(page),
		title: (titles.get(text) ?? 0) > 1 ? `${text}, site ${id}` : text,
		operator:
			operator && ofOperator >= 2
				? { name: operator, sites: ofOperator, slug: operatorSlug(operator) }
				: null,
		logo,
		photoSizes,
		country: facility && inCountry >= others ? { code: facility.country, sites: inCountry } : null,
		merged: target ? { slug: target.slug, heading: pageHeading(target) } : null,
		nearby: nearby.get(id) ?? [],
		campus: (() => {
			const group = campus.get(id);
			return group ? { slug: group.slug, sites: group.active } : null;
		})(),
		city: (() => {
			const name = cityOf.get(id);
			const page = name && facility ? cities.get(cityKey(facility.country, name)) : undefined;
			return page
				? { name: page.name, slug: page.slug, sites: page.total, country: page.countrySlug }
				: null;
		})(),
		changes: (changes.get(id) ?? []).toReversed(),
		datasheets: Object.fromEntries(
			(facility?.datasheet ?? []).flatMap(({ value }) => {
				const file = datasheetMirrors.get(value);
				return file ? [[value, file] as const] : [];
			})
		)
	};
}
