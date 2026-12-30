import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { MetaSchema } from '#lib/data/schema.ts';
import { facilityPages } from '#lib/facility/records.ts';
import { summarizeSources } from '#lib/stats/sources.ts';

export const csr = false;

export async function load() {
	const [metaText, pages] = await Promise.all([
		readFile('static/data/meta.json', 'utf8'),
		facilityPages()
	]);
	const meta = v.parse(MetaSchema, JSON.parse(metaText));
	const facilities = [...pages.values()].flatMap(({ removed, facility }) =>
		removed === null && facility ? [facility] : []
	);
	return { stats: summarizeSources(facilities, meta.generated) };
}
