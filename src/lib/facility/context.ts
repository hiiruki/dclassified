import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { type Logos, LogosSchema, SiteIndexSchema } from '#lib/data/schema.ts';
import { decodeSites } from '#lib/data/sites.ts';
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
	operator: { name: string; sites: number } | null;
	/** The operator's logo, when a directory has one. */
	logo: Logos[string] | null;
	country: { code: string; sites: number } | null;
	/** The site this one was merged into. */
	merged: { slug: string; heading: string } | null;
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
	return {
		pages,
		titles: tally(Array.from(pages.values(), pageTitle)),
		operatorOf: new Map(sites.map(({ id, operator }) => [id, operator])),
		operators: tally(sites.map(({ operator }) => operator)),
		countries: tally(sites.map(({ country }) => country)),
		logos
	};
}

let known: ReturnType<typeof read> | undefined;

/** Build time only, like the pages themselves. */
export async function pageContext(page: FacilityPage): Promise<PageContext> {
	known ??= read();
	const { pages, titles, operatorOf, operators, countries, logos } = await known;
	const { id, removed, facility, mergedInto } = page;
	/** A removed site is not in the list itself, so one other is enough. */
	const others = removed ? 1 : 2;

	const text = pageTitle(page);
	// The map can spell an operator differently from the record.
	const operator = operatorOf.get(id) ?? facility?.operator[0]?.value;
	const ofOperator = (operator && operators.get(operator)) || 0;
	const inCountry = (facility && countries.get(facility.country)) || 0;
	const target = mergedInto && pages.get(mergedInto);
	return {
		heading: pageHeading(page),
		indexed: isIndexed(page),
		title: (titles.get(text) ?? 0) > 1 ? `${text}, site ${id}` : text,
		operator: operator && ofOperator >= others ? { name: operator, sites: ofOperator } : null,
		logo: operator && facility ? (logos[operator] ?? null) : null,
		country: facility && inCountry >= others ? { code: facility.country, sites: inCountry } : null,
		merged: target ? { slug: target.slug, heading: pageHeading(target) } : null
	};
}
