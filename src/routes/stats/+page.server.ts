import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { MetaSchema, QualitySchema, SiteIndexSchema, SiteProfileSchema } from '#lib/data/schema.ts';
import { summarizeDataset } from '#lib/stats/dataset.ts';

export const csr = false;

export async function load() {
	const [metaText, qualityText, indexText, profileText, slugsText] = await Promise.all([
		readFile('static/data/meta.json', 'utf8'),
		readFile('static/data/quality.json', 'utf8'),
		readFile('static/data/index.json', 'utf8'),
		readFile('static/data/profile.json', 'utf8'),
		readFile('static/data/slugs.json', 'utf8')
	]);
	const meta = v.parse(MetaSchema, JSON.parse(metaText));
	const quality = v.parse(QualitySchema, JSON.parse(qualityText));
	const index = v.parse(SiteIndexSchema, JSON.parse(indexText));
	const profile = v.parse(SiteProfileSchema, JSON.parse(profileText));
	const slugs = new Map(
		Object.entries(JSON.parse(slugsText) as Record<string, number>).map(([slug, id]) => [id, slug])
	);
	return { stats: summarizeDataset({ meta, quality, index, profile, slugs }) };
}
