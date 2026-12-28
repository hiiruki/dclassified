import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import type { NaturalEarth } from './country.ts';
import type { WikidataItem } from './enrich.ts';
import type { OsmElement } from './normalize.ts';

const CACHE = new URL('.cache/', import.meta.url);
const USER_AGENT = 'dclassified-pipeline (+https://github.com/hiiruki/dclassified)';
const ATTEMPTS = 6;
const FIRST_WAIT_MS = 10_000;
/** A server that asks for more is not worth a running job. The next refresh tries again. */
const MAX_WAIT_MS = 15 * 60_000;

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const OVERPASS_QUERY = `[out:json][timeout:300][maxsize:536870912];
(
	nwr["telecom"="data_center"];
	nwr["building"="data_center"];
	nwr["industrial"="data_centre"];
	nwr["construction:telecom"="data_center"];
	nwr["proposed:telecom"="data_center"];
);
out geom;`;

const WIKIDATA_URL = 'https://query.wikidata.org/sparql';
const WIKIDATA_BATCH = 200;

/** Map units, not countries: only they separate overseas France and other parts with ISO codes. */
const NATURAL_EARTH_URL =
	'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_map_units.geojson';

interface Cached<T> {
	/** Day the source describes. */
	fetched: string;
	data: T;
}

export function retryAfterMs(header: string | null, now: number): number {
	if (!header) return 0;
	const seconds = Number(header);
	const wait = Number.isNaN(seconds) ? Date.parse(header) - now : seconds * 1000;
	return Math.max(0, wait || 0);
}

export async function request(url: string, body?: URLSearchParams, accept = 'application/json') {
	for (let attempt = 1; ; attempt++) {
		let failure: string;
		let wait = FIRST_WAIT_MS * 2 ** (attempt - 1);
		try {
			const response = await fetch(url, {
				method: body ? 'POST' : 'GET',
				headers: { 'User-Agent': USER_AGENT, Accept: accept },
				body: body ?? null,
				signal: AbortSignal.timeout(330_000)
			});
			if (response.ok) return await response.text();
			failure = `HTTP ${response.status}`;
			if (response.status !== 429 && response.status < 500) {
				throw new Error(`${url}: ${failure}`, { cause: 'permanent' });
			}
			wait = Math.max(wait, retryAfterMs(response.headers.get('retry-after'), Date.now()));
		} catch (error) {
			if (error instanceof Error && error.cause === 'permanent') throw error;
			failure = String(error);
		}
		if (attempt === ATTEMPTS || wait > MAX_WAIT_MS)
			throw new Error(`${url}: ${failure}, gave up after ${attempt} tries`);
		console.error(`${url}: ${failure}, next try in ${Math.round(wait / 1000)} s`);
		await sleep(wait);
	}
}

/** `load` runs online only; its result is what the next `--offline` run reads. */
async function cached<T>(name: string, offline: boolean, load: () => Promise<Cached<T>>) {
	const file = new URL(name, CACHE);
	if (offline) {
		if (!existsSync(file)) throw new Error(`No cached ${name}. Run once without --offline.`);
		return JSON.parse(await readFile(file, 'utf8')) as Cached<T>;
	}
	const result = await load();
	await mkdir(CACHE, { recursive: true });
	const partial = new URL(`${name}.partial`, CACHE);
	await writeFile(partial, JSON.stringify(result));
	await rename(partial, file);
	return result;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Overpass reports a timeout or a full memory as a 200 with part of the data and a `remark`. */
export function parseOverpass(text: string): Cached<OsmElement[]> {
	if (!text.trimStart().startsWith('{')) {
		throw new Error(`Overpass did not answer with JSON: ${text.slice(0, 300)}`);
	}
	const { remark, elements, osm3s } = JSON.parse(text);
	if (remark) throw new Error(`Overpass answer is incomplete: ${remark}`);
	if (!Array.isArray(elements) || elements.length === 0) throw new Error('Overpass sent nothing');
	// Not the clock: a server can lag days behind the map.
	const fetched = /^\d{4}-\d{2}-\d{2}/.exec(osm3s?.timestamp_osm_base ?? '')?.[0];
	if (!fetched) throw new Error('Overpass did not say how old its data is');
	return { fetched, data: elements };
}

export function fetchOsm(offline: boolean): Promise<Cached<OsmElement[]>> {
	return cached('osm.json', offline, async () =>
		parseOverpass(await request(OVERPASS_URL, new URLSearchParams({ data: OVERPASS_QUERY })))
	);
}

type SparqlRow = Record<string, { value: string } | undefined>;

/** With several websites and none preferred, there is no telling which country's it is. */
export function readWebsite({ website, websites }: SparqlRow): string | null {
	return websites?.value === '1' ? (website?.value ?? null) : null;
}

/** Label and official website of each item. SPARQL, because the entity API fails on one bad ID. */
export function fetchWikidata(qids: string[], offline: boolean) {
	return cached('wikidata.json', offline, async () => {
		const items: Record<string, WikidataItem> = {};
		for (let i = 0; i < qids.length; i += WIKIDATA_BATCH) {
			const values = qids.slice(i, i + WIKIDATA_BATCH).map((qid) => `wd:${qid}`);
			const query = `SELECT ?item (SAMPLE(?en) AS ?label) (SAMPLE(?mul) AS ?fallback) (SAMPLE(STR(?url)) AS ?website) (COUNT(DISTINCT ?url) AS ?websites) WHERE {
	VALUES ?item { ${values.join(' ')} }
	OPTIONAL { ?item rdfs:label ?en. FILTER(LANG(?en) = "en") }
	OPTIONAL { ?item rdfs:label ?mul. FILTER(LANG(?mul) = "mul") }
	OPTIONAL { ?item wdt:P856 ?url } # preferred values only, when there are any
} GROUP BY ?item`;
			const text = await request(
				WIKIDATA_URL,
				new URLSearchParams({ query }),
				'application/sparql-results+json'
			);
			const rows: SparqlRow[] = JSON.parse(text).results.bindings;
			for (const row of rows) {
				const qid = row.item?.value.split('/').pop() ?? '';
				items[qid] = {
					label: row.label?.value ?? row.fallback?.value ?? null,
					website: readWebsite(row)
				};
			}
		}
		return { fetched: today(), data: items };
	});
}

/** Pinned to a release, so one download lasts until the version above changes. */
export async function fetchCountries(offline: boolean): Promise<NaturalEarth> {
	const file = new URL('natural-earth-5.1.2.json', CACHE);
	const { data } = await cached<NaturalEarth>(
		'natural-earth-5.1.2.json',
		offline || existsSync(file),
		async () => ({ fetched: today(), data: JSON.parse(await request(NATURAL_EARTH_URL)) })
	);
	return data;
}
