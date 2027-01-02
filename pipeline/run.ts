import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import * as v from 'valibot';
import {
	ChangeLogSchema,
	CuratedFileSchema,
	DetailsSchema,
	DirectoryFactsSchema,
	DirectoryFileSchema,
	IdMapSchema,
	LocationCheckFileSchema,
	LogoFileSchema,
	LogosSchema,
	MetaSchema,
	OperatorDetailsSchema,
	OperatorWebsitesSchema,
	SearchIndexSchema,
	SiteFactsSchema,
	SiteIndexSchema,
	WithheldSchema
} from '../src/lib/data/schema.ts';
import { build } from './build.ts';
import { datasetDate, detectChanges, recordChanges } from './changes.ts';
import { createCountryLocator } from './country.ts';
import { countOld } from './curated.ts';
import {
	buildFiles,
	buildIndex,
	buildMeta,
	buildSearch,
	findDrop,
	sameButDates
} from './export.ts';
import { fetchCountries, fetchOsm, fetchWikidata } from './fetch.ts';
import { matchLogos } from './logos.ts';
import { diff, summarize } from './summary.ts';

const ROOT = new URL('../', import.meta.url);
const DETAILS = 'static/data/details/';
/** Git-ignored and on the same disk, so a finished file moves into place in one step. */
const PENDING = 'pipeline/.cache/pending/';
const offline = process.argv.includes('--offline');

async function readData<T extends v.GenericSchema>(path: string, schema: T) {
	const file = new URL(path, ROOT);
	if (!existsSync(file)) return null;
	const result = v.safeParse(schema, JSON.parse(await readFile(file, 'utf8')));
	if (result.success) return result.output;
	const problems = result.issues.map((issue) => `${v.getDotPath(issue)}: ${issue.message}`);
	throw new Error(`${path} is invalid:\n${problems.join('\n')}`);
}

async function jsonFiles(folder: string): Promise<string[]> {
	const url = new URL(folder, ROOT);
	if (!existsSync(url)) return [];
	return (await readdir(url)).filter((name) => name.endsWith('.json')).sort();
}

const metaBefore = await readData('static/data/meta.json', MetaSchema);
const detailFiles = await jsonFiles(DETAILS);
const ids = await readData('data/ids.json', IdMapSchema);
if (!ids && detailFiles.length > 0) {
	throw new Error(
		`data/ids.json is missing but ${DETAILS} is not empty. Every public URL would change. Restore it from git.`
	);
}
const details = await Promise.all(
	detailFiles.map((name) => readData(`${DETAILS}${name}`, DetailsSchema))
);
const previous = {
	ids: ids ?? [],
	details: new Map(details.flatMap((list) => (list ?? []).map((site) => [site.id, site])))
};

const curated = new Map<string, v.InferOutput<typeof CuratedFileSchema>>();
for (const name of await jsonFiles('data/curated/')) {
	const file = await readData(`data/curated/${name}`, CuratedFileSchema);
	if (file) curated.set(basename(name, '.json'), file);
}

const directories = new Map<string, v.InferOutput<typeof DirectoryFileSchema>>();
for (const name of await jsonFiles('data/directories/')) {
	const file = await readData(`data/directories/${name}`, DirectoryFileSchema);
	if (file) directories.set(basename(name, '.json'), file);
}
const directoryFacts = (await readData('data/directory-facts.json', DirectoryFactsSchema)) ?? [];
const siteFacts = (await readData('data/site-facts.json', SiteFactsSchema)) ?? [];
const operatorPages = (await readData('data/operator-details.json', OperatorDetailsSchema)) ?? [];
const operatorDatasheets =
	(await readData('data/operator-datasheets.json', OperatorDetailsSchema)) ?? [];
const operatorWebsites = await readData('data/operator-websites.json', OperatorWebsitesSchema);
const locationChecks = await readData('data/location-checks.json', LocationCheckFileSchema);

const withheld = await readData('data/withheld.json', WithheldSchema);
if (!withheld) {
	throw new Error('data/withheld.json is missing. Withheld records would come back.');
}

const logoCatalogs = (
	await Promise.all([
		readData('data/logos.json', LogoFileSchema),
		readData('data/logos-baxtel.json', LogoFileSchema),
		readData('data/logos-official.json', LogoFileSchema)
	])
).filter((file) => file !== null);
const firstLogoCatalog = logoCatalogs[0];
const logoFile = firstLogoCatalog
	? {
			source: firstLogoCatalog.source,
			accessed: logoCatalogs
				.map((file) => file.accessed)
				.sort()
				.at(-1) as string,
			entries: logoCatalogs.flatMap((file) => file.entries)
		}
	: null;

const locate = createCountryLocator(await fetchCountries(offline));
const osm = await fetchOsm(offline);
const qids = osm.data.map(({ tags }) => tags['operator:wikidata'] ?? '');
const wikidata = await fetchWikidata(
	[...new Set(qids)].filter((qid) => /^Q\d+$/.test(qid)).sort(),
	offline
);

const result = build(
	{
		osm,
		wikidata,
		curated,
		directories,
		operatorPages,
		directoryFacts,
		siteFacts,
		operatorDatasheets,
		operatorWebsites: operatorWebsites ?? undefined,
		locationChecks,
		withheld,
		locate
	},
	previous
);
const {
	active,
	all,
	reviews,
	matched,
	merged,
	websitesFilled,
	filledFacts,
	filled,
	cleaned,
	locationCorrected,
	outvoted,
	campuses,
	skipped
} = result;
const today = new Date().toISOString().slice(0, 10);
const storedChanges = (await readData('data/changes.json', ChangeLogSchema)) ?? [];
const baseline = storedChanges.find((entry) => entry.kind === 'baseline') ?? {
	date: osm.fetched,
	kind: 'baseline' as const,
	count: active.length
};
const detected = detectChanges(previous.details, all, today, result.ids);
const changes = recordChanges(storedChanges, detected, baseline);
const differences = diff(previous.details, all);
const changed =
	differences.added.length + differences.changed.length + differences.removed.length > 0;
const generated = datasetDate(changed, today, changes, metaBefore?.generated);
const meta = buildMeta(active, generated);
const index = v.parse(SiteIndexSchema, buildIndex(active, result.ids, generated));
const search = v.parse(SearchIndexSchema, buildSearch(active, index));
const logos = v.parse(LogosSchema, matchLogos(index.operators, logoFile));
const files = buildFiles(all, result.ids, reviews, index, search, meta, logos, changes);

const summary = summarize(meta, metaBefore, differences, result.ids, [
	`${osm.data.length} OpenStreetMap elements, ${curated.size} curated files and ${[...directories.values()].reduce((sum, file) => sum + file.entries.length, 0)} directory listings read`,
	`${Object.keys(logos).length} operator logos matched to ${logoFile?.entries.length ?? 0} provider logos`,
	countOld(curated.values(), osm.fetched),
	`${websitesFilled} sites filled with an operator website`,
	`${directoryFacts.length} facts read from the text of directory listings`,
	`${filledFacts} sites filled from ${siteFacts.length} entries of registers, filings and site lists`,
	`${filled} sites filled from ${operatorPages.length} operator pages and ${operatorDatasheets.length} datasheets`,
	`${cleaned} conflicting directory claims removed`,
	`${locationCorrected} locations corrected by two independent geocoders`,
	`${outvoted} locations moved to where two other directories agree`,
	`${merged} records merged into another record of the same site`,
	`listed sites found on the map: ${matched.code} by code or name, ${matched.street} by street address, ${matched.place} by place, ${matched.only} as the only one in the city`,
	`${campuses.length} campuses represented by the sites inside them`,
	`${reviews.length} uncertain pairs in \`data/review.json\``,
	...skipped.map(({ ref, reason }) => `skipped \`${ref}\`: ${reason}`)
]);
// Not into the log of a workflow too: its runner obeys commands there, and a mapped name can hold one.
if (process.env.SUMMARY_PATH) await writeFile(process.env.SUMMARY_PATH, summary);
else console.log(summary);

const drop = findDrop(metaBefore, meta.total);
if (drop) throw new Error(`${drop}. Nothing was written.`);

const stale = detailFiles.filter((name) => !files.has(`${DETAILS}${name}`));
const unchanged = await Promise.all(
	[...files].map(async ([path, text]) => {
		const file = new URL(path, ROOT);
		return existsSync(file) && sameButDates(await readFile(file, 'utf8'), text);
	})
);
if (stale.length === 0 && metaBefore?.generated === generated && unchanged.every(Boolean)) {
	console.log('Nothing but dates changed, files left as they are.');
} else {
	await mkdir(new URL(DETAILS, ROOT), { recursive: true });
	await mkdir(new URL(PENDING, ROOT), { recursive: true });
	for (const path of files.keys()) {
		const folder = path.slice(0, path.lastIndexOf('/') + 1);
		if (folder) await mkdir(new URL(folder, ROOT), { recursive: true });
	}
	const pending = (path: string) => new URL(`${PENDING}${path.replaceAll('/', '__')}`, ROOT);
	for (const [path, text] of files) await writeFile(pending(path), text);
	for (const name of stale) await rm(new URL(`${DETAILS}${name}`, ROOT));
	for (const folder of ['static/data/countries/', 'static/data/operators/']) {
		const expected = new Set(
			[...files.keys()]
				.filter((path) => path.startsWith(folder))
				.map((path) => path.slice(folder.length))
		);
		const existing = await readdir(new URL(folder, ROOT)).catch(() => []);
		for (const name of existing) {
			if (name.endsWith('.json') && !expected.has(name))
				await rm(new URL(`${folder}${name}`, ROOT));
		}
	}
	for (const path of files.keys()) await rename(pending(path), new URL(path, ROOT));
}
