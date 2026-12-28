import { readdir, readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { DetailsSchema, type Facility, IdMapSchema, WithheldSchema } from '#lib/data/schema.ts';

/** What the page of a site needs. It runs while the pages are built, never in a browser. */
export interface FacilityPage {
	id: number;
	slug: string;
	/** Date the site left every source or was withheld. */
	removed: string | null;
	/** The slug of the site this one turned out to be, unless that one is withheld. */
	mergedInto: string | null;
	/** Null when the record was withheld: only the address of the page is left. */
	facility: Facility | null;
}

const DETAILS = 'static/data/details/';

async function read(): Promise<Map<string, FacilityPage>> {
	const files = (await readdir(DETAILS)).filter((name) => name.endsWith('.json'));
	const lists = await Promise.all(
		files.map(async (name) =>
			v.parse(DetailsSchema, JSON.parse(await readFile(DETAILS + name, 'utf8')))
		)
	);
	const records = new Map(lists.flat().map((facility) => [facility.id, facility]));
	const withheld = v.parse(
		WithheldSchema,
		JSON.parse(await readFile('data/withheld.json', 'utf8'))
	);
	const published = new Set(lists.flat().flatMap(({ refs }) => refs));
	const late = withheld.filter(({ ref }) => published.has(ref)).map(({ ref }) => ref);
	if (late.length > 0) {
		throw new Error(
			`Withheld, but still in static/data/: ${late.join(', ')}. Run \`pnpm data\` and commit its files.`
		);
	}
	const ids = v.parse(IdMapSchema, JSON.parse(await readFile('data/ids.json', 'utf8')));
	const slugs = new Map(ids.map(({ id, slug }) => [id, slug]));
	return new Map(
		ids.map(({ id, slug, removed, mergedInto }) => [
			slug,
			{
				id,
				slug,
				removed,
				mergedInto:
					(mergedInto !== null && records.has(mergedInto) && slugs.get(mergedInto)) || null,
				facility: records.get(id) ?? null
			}
		])
	);
}

let pages: ReturnType<typeof read> | undefined;

/** Every site that ever had an ID, by slug. Public addresses never stop working. */
export const facilityPages = (): ReturnType<typeof read> => {
	pages ??= read();
	return pages;
};

/** Search engines get the pages that say something: active, and with a name or an operator. */
export const isIndexed = ({ removed, facility }: FacilityPage): boolean =>
	removed === null && facility !== null && facility.name.length + facility.operator.length > 0;
