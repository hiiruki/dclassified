import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	writeFileSync
} from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { distance, type LonLat, round } from '../pipeline/geo.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DETAILS = `${ROOT}static/data/details`;
const CACHE = `${ROOT}pipeline/.cache/location-checks`;
const OUTPUT = `${ROOT}data/location-checks.json`;
const USER_AGENT = 'dclassified-pipeline (+https://github.com/hiiruki/dclassified)';
const TODAY = new Date().toISOString().slice(0, 10);
const GOOGLE_KEY = process.env.GOOGLE_GEOCODING_API_KEY ?? process.env.GOOGLE_MAPS_API_KEY;

type Source = 'census' | 'ban' | 'postcodes' | 'arcgis' | 'nominatim' | 'google';
type Level = 'address' | 'postcode' | 'city';

interface Check {
	source: Source;
	url: string;
	accessed: string;
	matched: boolean;
	level: Level;
	position?: LonLat;
	label?: string;
	score?: number;
}

interface Facility {
	id: number;
	name: string;
	operator: string;
	address: string;
	city?: string;
	country: string;
	position: LonLat;
	precision: string;
	locationSource: string;
}

interface LocationEntry {
	id: number;
	address: string;
	position: LonLat;
	precision: string;
	locationSource: string;
	verdict: 'confirmed' | 'corrected' | 'mismatch' | 'unverified';
	checks: (Check & { distanceM?: number })[];
	correction?: { position: LonLat; precision: 'address'; source: string; accessed: string };
}

const args = new Set(process.argv.slice(2));
const flag = (name: string) => args.has(`--${name}`);
const option = (name: string) => {
	const value = process.argv.find((item) => item.startsWith(`--${name}=`));
	return value?.slice(name.length + 3);
};
const force = flag('force');
const reportOnly = flag('report-only');
const limit = Number(option('limit') ?? 0);
const concurrency = Number(option('concurrency') ?? 2);

const SOURCE_ORDER: Source[] = ['census', 'ban', 'postcodes', 'arcgis', 'nominatim', 'google'];
/** How far the buildings of one campus can be from the point of its address. */
const CAMPUS_M = 2000;
const SPECIAL_COUNTRIES = new Set(['US', 'FR', 'GB']);
const DIRECTORY_HOST =
	/(?:^|\.)(?:datacentermap\.com|datacentreinfo\.com|baxtel\.com|peeringdb\.com)$/i;
const STOP = new Set([
	'data',
	'center',
	'centre',
	'datacenter',
	'building',
	'business',
	'park',
	'district',
	'city',
	'suite',
	'floor',
	'unit',
	'street',
	'road',
	'avenue',
	'boulevard',
	'drive',
	'lane',
	'way',
	'north',
	'south',
	'east',
	'west',
	'new',
	'and',
	'the',
	'for',
	'from',
	'with',
	'inc',
	'llc',
	'ltd',
	'gmbh',
	'srl',
	'spa',
	'pvt'
]);
const COUNTRIES = new Intl.DisplayNames(['en'], { type: 'region' });

function normalizeText(value: string): string {
	return value
		.normalize('NFKD')
		.replace(/[\u0300-\u036f]/g, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}

function significant(value: string): string[] {
	return normalizeText(value)
		.split(' ')
		.filter((token) => token.length >= 4 && !STOP.has(token));
}

function requiredNumbers(value: string): string[] {
	const parts = value
		.split(',')
		.map((part) => part.trim())
		.slice(0, 2)
		.join(' ');
	return (parts.match(/\b(?:\d{1,4}[a-z]?|[a-z]\d{1,4})\b/gi) ?? []).map(normalizeText);
}

function addressMatches(
	input: string,
	label: string,
	city?: string,
	current?: LonLat,
	candidate?: LonLat
): boolean {
	if (!label) return false;
	const target = normalizeText(label);
	const compact = target.replaceAll(' ', '');
	const tokens = new Set(target.split(' '));
	const numbers = requiredNumbers(input);
	if (numbers.length > 0 && !numbers.every((number) => compact.includes(number))) return false;
	const cityTokens = significant(city ?? '');
	if (cityTokens.length > 0 && !cityTokens.some((token) => tokens.has(token))) {
		// Local-language names and districts next to the city are fine when the result is close.
		if (!current || !candidate || distance(current, candidate) > 50_000) return false;
	}
	if (cityTokens.length === 0 && current && candidate) {
		if (distance(current, candidate) > 25_000) return false;
	}
	const words = significant(input);
	if (words.length === 0) return true;
	return words.some((word) => tokens.has(word));
}

function countryName(code: string): string {
	try {
		return COUNTRIES.of(code) ?? code;
	} catch {
		return code;
	}
}

function queryText(facility: Facility): string {
	const name = countryName(facility.country);
	const lower = normalizeText(facility.address);
	return lower.includes(normalizeText(name)) || lower.includes(facility.country.toLowerCase())
		? facility.address
		: `${facility.address}, ${name}`;
}

function ukPostcode(address: string): string | undefined {
	const match = address.match(/\b([A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2})\b/i);
	return match?.[1]?.toUpperCase().replace(/\s+/g, ' ');
}

function isReplaceable(facility: Facility): boolean {
	if (facility.precision === 'city' || facility.precision === 'country') return true;
	try {
		return DIRECTORY_HOST.test(new URL(facility.locationSource).hostname);
	} catch {
		return false;
	}
}

function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		if (quoted) {
			if (char === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else quoted = false;
			} else field += char;
		} else if (char === '"') {
			quoted = true;
		} else if (char === ',') {
			row.push(field);
			field = '';
		} else if (char === '\n' || char === '\r') {
			if (char === '\r' && text[i + 1] === '\n') i++;
			row.push(field);
			field = '';
			if (row.length > 1 || row[0] !== '') rows.push(row);
			row = [];
		} else field += char;
	}
	if (field !== '' || row.length > 0) {
		row.push(field);
		if (row.length > 1 || row[0] !== '') rows.push(row);
	}
	return rows;
}

function csvCell(value: string): string {
	return `"${value.replaceAll('"', '""')}"`;
}

function loadFacilities(): Facility[] {
	const facilities: Facility[] = [];
	const previous = new Map<number, LocationEntry>();
	if (existsSync(OUTPUT)) {
		const file = JSON.parse(readFileSync(OUTPUT, 'utf8')) as { entries?: LocationEntry[] };
		for (const entry of file.entries ?? []) previous.set(entry.id, entry);
	}
	for (const file of readdirSync(DETAILS).filter((name) => name.endsWith('.json'))) {
		const list = JSON.parse(readFileSync(`${DETAILS}/${file}`, 'utf8')) as {
			id: number;
			name: { value: string }[];
			operator?: { value: string }[];
			address?: { value: string }[];
			city?: { value: string }[];
			country: string;
			location: { position: [number, number]; precision: string; source: string };
			removed: string | null;
		}[];
		for (const facility of list) {
			if (facility.removed !== null) continue;
			const address = facility.address?.[0]?.value;
			if (!address) continue;
			let { position, precision, source } = facility.location;
			const entry = previous.get(facility.id);
			const same = (a: [number, number], b: [number, number]) =>
				Math.abs(a[0] - b[0]) <= 1e-6 && Math.abs(a[1] - b[1]) <= 1e-6;
			if (
				entry?.correction &&
				same(position, entry.correction.position) &&
				precision === entry.correction.precision &&
				source === entry.correction.source
			) {
				position = entry.position;
				precision = entry.precision;
				source = entry.locationSource;
			}
			facilities.push({
				id: facility.id,
				name: facility.name[0]?.value ?? '',
				operator: facility.operator?.[0]?.value ?? '',
				address,
				city: facility.city?.[0]?.value,
				country: facility.country,
				position,
				precision,
				locationSource: source
			});
		}
	}
	return facilities.sort((a, b) => a.id - b.id);
}

function cacheFile(source: Source): string {
	return `${CACHE}/${source}.json`;
}

function loadCache(source: Source): Map<number, Check> {
	const file = cacheFile(source);
	if (!existsSync(file)) return new Map();
	const data = JSON.parse(readFileSync(file, 'utf8')) as { checks?: Record<string, Check> };
	return new Map(
		Object.entries(data.checks ?? {}).map(([id, check]) => [Number(id), check as Check])
	);
}

function saveCache(source: Source, checks: Map<number, Check>) {
	mkdirSync(CACHE, { recursive: true });
	const partial = `${cacheFile(source)}.partial`;
	writeFileSync(partial, JSON.stringify({ accessed: TODAY, checks: Object.fromEntries(checks) }));
	renameSync(partial, cacheFile(source));
}

/** A site that got another address since it was asked about is asked about again. */
function forgetOldAddresses(facilities: Facility[]) {
	for (const source of SOURCE_ORDER) {
		const cache = loadCache(source);
		const old = facilities.filter((facility) => {
			const check = cache.get(facility.id);
			if (!check) return false;
			const asked = decodeURIComponent(check.url.replaceAll('+', ' '));
			const { address } = facility;
			return !asked.includes(source === 'postcodes' ? (ukPostcode(address) ?? address) : address);
		});
		if (old.length === 0) continue;
		for (const { id } of old) cache.delete(id);
		saveCache(source, cache);
		console.log(`${source}: ${old.length} sites have another address now`);
	}
}

async function fetchWithRetry(
	url: string,
	init: RequestInit = {},
	attempts = 3
): Promise<Response> {
	let error: unknown;
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			const response = await fetch(url, {
				...init,
				headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...init.headers },
				signal: AbortSignal.timeout(30_000)
			});
			if (response.ok) return response;
			if (response.status !== 429 && response.status < 500) {
				throw new Error(`${url}: HTTP ${response.status}`);
			}
			const retryAfter = Number(response.headers.get('retry-after'));
			const wait =
				Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * attempt;
			error = new Error(`${url}: HTTP ${response.status}`);
			if (attempt < attempts) await sleep(Math.min(wait, 15_000));
		} catch (caught) {
			error = caught;
			if (
				caught instanceof Error &&
				caught.message.includes('HTTP 4') &&
				!caught.message.includes('429')
			) {
				throw caught;
			}
			if (attempt < attempts) await sleep(1000 * attempt);
		}
	}
	throw error instanceof Error ? error : new Error(String(error));
}

function chunk<T>(items: T[], size: number): T[][] {
	const chunks: T[][] = [];
	for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
	return chunks;
}

async function runCensus(facilities: Facility[]) {
	const cache = force ? new Map<number, Check>() : loadCache('census');
	const targets = facilities.filter(
		(facility) => facility.country === 'US' && !cache.has(facility.id)
	);
	const selected = limit > 0 ? targets.slice(0, limit) : targets;
	for (const batch of chunk(selected, 500)) {
		const body = batch
			.map((facility) =>
				[
					String(facility.id),
					facility.address,
					facility.city ?? '',
					'',
					facility.address.match(/\b\d{5}(?:-\d{4})?\b/)?.[0] ?? ''
				]
					.map(csvCell)
					.join(',')
			)
			.join('\n');
		const form = new FormData();
		form.set('addressFile', new Blob([body], { type: 'text/csv' }), 'addresses.csv');
		form.set('benchmark', 'Public_AR_Current');
		form.set('vintage', 'Current_Current');
		const response = await fetchWithRetry(
			'https://geocoding.geo.census.gov/geocoder/locations/addressbatch',
			{ method: 'POST', body: form, headers: { 'User-Agent': USER_AGENT } }
		);
		const rows = parseCsv(await response.text());
		const byId = new Map(rows.map((row) => [row[0], row]));
		for (const facility of batch) {
			const row = byId.get(String(facility.id));
			const matched = row?.[2] === 'Match' && Boolean(row?.[4]) && Boolean(row?.[5]);
			const coords = row?.[5]?.split(',').map(Number) ?? [];
			const [lon, lat] = coords;
			const position: LonLat | undefined =
				matched &&
				coords.length === 2 &&
				typeof lon === 'number' &&
				Number.isFinite(lon) &&
				typeof lat === 'number' &&
				Number.isFinite(lat)
					? [lon, lat]
					: undefined;
			const url =
				'https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?' +
				new URLSearchParams({
					address: facility.address,
					benchmark: 'Public_AR_Current',
					format: 'json'
				});
			const label = row?.[4]?.trim();
			const ok = Boolean(
				position &&
				label &&
				addressMatches(facility.address, label, facility.city, facility.position, position)
			);
			cache.set(facility.id, {
				source: 'census',
				url,
				accessed: TODAY,
				matched: ok,
				level: 'address',
				...(ok ? { position, label } : {})
			});
		}
		saveCache('census', cache);
		console.log(`census: ${cache.size} checked`);
	}
}

async function runBan(facilities: Facility[]) {
	const cache = force ? new Map<number, Check>() : loadCache('ban');
	const targets = facilities.filter(
		(facility) => facility.country === 'FR' && !cache.has(facility.id)
	);
	const selected = limit > 0 ? targets.slice(0, limit) : targets;
	for (const batch of chunk(selected, 500)) {
		const csv = [
			'id,adresse',
			...batch.map((facility) => `${facility.id},${csvCell(facility.address)}`)
		].join('\n');
		const form = new FormData();
		form.set('data', new Blob([csv], { type: 'text/csv' }), 'addresses.csv');
		form.set('columns', 'adresse');
		for (const column of ['result_label', 'result_score', 'result_type', 'latitude', 'longitude']) {
			form.append('result_columns', column);
		}
		const response = await fetchWithRetry('https://api-adresse.data.gouv.fr/search/csv/', {
			method: 'POST',
			body: form
		});
		const rows = parseCsv(await response.text());
		const header = rows.shift() ?? [];
		const index = (name: string) => header.indexOf(name);
		const byId = new Map(rows.map((row) => [row[0], row]));
		for (const facility of batch) {
			const row = byId.get(String(facility.id));
			const score = Number(row?.[index('result_score')] ?? '');
			const type = row?.[index('result_type')] ?? '';
			const label = row?.[index('result_label')]?.trim() ?? '';
			const lat = Number(row?.[index('latitude')]);
			const lon = Number(row?.[index('longitude')]);
			const ok =
				Number.isFinite(score) &&
				score >= 0.6 &&
				(type === 'housenumber' || type === 'street') &&
				Number.isFinite(lat) &&
				Number.isFinite(lon) &&
				addressMatches(facility.address, label, facility.city, facility.position, [lon, lat]);
			const url = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(facility.address)}&limit=1`;
			cache.set(facility.id, {
				source: 'ban',
				url,
				accessed: TODAY,
				matched: ok,
				level: 'address',
				...(ok
					? { position: [lon, lat] as LonLat, label, score: Math.round(score * 100) / 100 }
					: {})
			});
		}
		saveCache('ban', cache);
		console.log(`ban: ${cache.size} checked`);
	}
}

async function runPostcodes(facilities: Facility[]) {
	const cache = force ? new Map<number, Check>() : loadCache('postcodes');
	const targets = facilities.filter(
		(facility) =>
			facility.country === 'GB' && Boolean(ukPostcode(facility.address)) && !cache.has(facility.id)
	);
	const selected = limit > 0 ? targets.slice(0, limit) : targets;
	const groups = new Map<string, Facility[]>();
	for (const facility of selected) {
		const postcode = ukPostcode(facility.address);
		if (!postcode) continue;
		const list = groups.get(postcode) ?? [];
		list.push(facility);
		groups.set(postcode, list);
	}
	for (const batch of chunk([...groups.entries()], 100)) {
		const response = await fetchWithRetry('https://api.postcodes.io/postcodes', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
			body: JSON.stringify({ postcodes: batch.map(([postcode]) => postcode) })
		});
		const data = (await response.json()) as {
			result?: {
				query: string;
				result: { postcode: string; latitude: number; longitude: number } | null;
			}[];
		};
		const byQuery = new Map(
			(data.result ?? []).map((entry) => [
				entry.query.toUpperCase().replace(/\s+/g, ' '),
				entry.result
			])
		);
		for (const [postcode, list] of batch) {
			const result = byQuery.get(postcode);
			const ok = Boolean(
				result && Number.isFinite(result.latitude) && Number.isFinite(result.longitude)
			);
			for (const facility of list) {
				cache.set(facility.id, {
					source: 'postcodes',
					url: `https://api.postcodes.io/postcodes/${encodeURIComponent(postcode)}`,
					accessed: TODAY,
					matched: ok,
					level: 'postcode',
					...(ok && result
						? {
								position: [result.longitude, result.latitude] as LonLat,
								label: result.postcode
							}
						: {})
				});
			}
		}
		saveCache('postcodes', cache);
		console.log(`postcodes: ${cache.size} checked`);
	}
}

interface Candidate {
	address?: string;
	score?: number;
	location?: { x: number; y: number };
}

async function arcgisCheck(facility: Facility): Promise<Check> {
	const query = queryText(facility);
	const url =
		'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?' +
		new URLSearchParams({
			SingleLine: query,
			f: 'json',
			maxLocations: '3',
			outFields: 'Match_addr,Addr_type,Place_addr'
		});
	const response = await fetchWithRetry(url);
	const data = (await response.json()) as {
		candidates?: Candidate[];
		error?: { message?: string };
	};
	if (data.error) throw new Error(`arcgis: ${data.error.message ?? 'error'}`);
	let best: Candidate | undefined;
	for (const candidate of data.candidates ?? []) {
		if (!candidate.location || !candidate.address) continue;
		if ((candidate.score ?? 0) < 75) continue;
		if (
			!addressMatches(facility.address, candidate.address, facility.city, facility.position, [
				candidate.location.x,
				candidate.location.y
			])
		)
			continue;
		if (!best || (candidate.score ?? 0) > (best.score ?? 0)) best = candidate;
	}
	if (!best?.location) {
		return { source: 'arcgis', url, accessed: TODAY, matched: false, level: 'address' };
	}
	return {
		source: 'arcgis',
		url,
		accessed: TODAY,
		matched: true,
		level: 'address',
		position: [best.location.x, best.location.y],
		label: best.address ?? '',
		score: best.score
	};
}

interface NominatimResult {
	lat?: string;
	lon?: string;
	display_name?: string;
	importance?: number;
}

async function nominatimCheck(facility: Facility): Promise<Check> {
	const query = queryText(facility);
	const url =
		'https://nominatim.openstreetmap.org/search?' +
		new URLSearchParams({
			q: query,
			format: 'jsonv2',
			limit: '3',
			addressdetails: '1',
			'accept-language': 'en'
		});
	const response = await fetchWithRetry(url);
	const data = (await response.json()) as NominatimResult[];
	let best: NominatimResult | undefined;
	for (const result of data) {
		const lon = Number(result.lon);
		const lat = Number(result.lat);
		if (!Number.isFinite(lon) || !Number.isFinite(lat) || !result.display_name) continue;
		if (
			!addressMatches(facility.address, result.display_name, facility.city, facility.position, [
				lon,
				lat
			])
		)
			continue;
		if (!best || (result.importance ?? 0) > (best.importance ?? 0)) best = result;
	}
	if (!best?.display_name) {
		return { source: 'nominatim', url, accessed: TODAY, matched: false, level: 'address' };
	}
	return {
		source: 'nominatim',
		url,
		accessed: TODAY,
		matched: true,
		level: 'address',
		position: [Number(best.lon), Number(best.lat)],
		label: best.display_name,
		score: best.importance
	};
}

interface GoogleResult {
	formatted_address?: string;
	geometry?: { location?: { lat: number; lng: number } };
	partial_match?: boolean;
}

async function googleCheck(facility: Facility): Promise<Check> {
	if (!GOOGLE_KEY) {
		return {
			source: 'google',
			url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(queryText(facility))}`,
			accessed: TODAY,
			matched: false,
			level: 'address'
		};
	}
	const query = queryText(facility);
	const request =
		'https://maps.googleapis.com/maps/api/geocode/json?' +
		new URLSearchParams({ address: query, key: GOOGLE_KEY });
	const response = await fetchWithRetry(request);
	const data = (await response.json()) as { status?: string; results?: GoogleResult[] };
	const result = data.results?.[0];
	const location = result?.geometry?.location;
	const label = result?.formatted_address ?? '';
	const ok = Boolean(
		data.status === 'OK' &&
		!result?.partial_match &&
		location &&
		Number.isFinite(location.lat) &&
		Number.isFinite(location.lng) &&
		addressMatches(facility.address, label, facility.city, facility.position, [
			location.lng,
			location.lat
		])
	);
	const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
	return {
		source: 'google',
		url,
		accessed: TODAY,
		matched: ok,
		level: 'address',
		...(ok && location && label ? { position: [location.lng, location.lat] as LonLat, label } : {})
	};
}

function batchChecksFor(facility: Facility, caches: Map<Source, Map<number, Check>>): Check[] {
	return (['census', 'ban', 'postcodes'] as Source[])
		.map((source) => caches.get(source)?.get(facility.id))
		.filter((check): check is Check => Boolean(check));
}

function allChecksFor(facility: Facility, caches: Map<Source, Map<number, Check>>): Check[] {
	return SOURCE_ORDER.map((source) => caches.get(source)?.get(facility.id)).filter(
		(check): check is Check => Boolean(check)
	);
}

function hasConfirmedCheck(facility: Facility, checks: Check[]): boolean {
	return checks.some((check) => {
		if (!check.matched || !check.position) return false;
		const limitM = check.level === 'postcode' ? 1500 : 200;
		return distance(facility.position, check.position) <= limitM;
	});
}

/** No address check is near, and at least one is far: the source or the geocoder is wrong. */
const isFarOff = (facility: Facility, checks: Check[]) =>
	!hasConfirmedCheck(facility, checks) &&
	checks.some(
		({ matched, position }) =>
			matched && position !== undefined && distance(facility.position, position) > 500
	);

async function runPending(targets: Facility[]) {
	const arcgisCache = force ? new Map<number, Check>() : loadCache('arcgis');
	const nominatimCache = force ? new Map<number, Check>() : loadCache('nominatim');
	const selected = targets
		.filter((facility) => !arcgisCache.has(facility.id) && !nominatimCache.has(facility.id))
		.slice(0, limit > 0 ? limit : undefined);
	if (selected.length === 0) return;
	let index = 0;
	let completed = 0;
	const workers: ('arcgis' | 'nominatim')[] = Array.from(
		{ length: concurrency },
		() => 'arcgis' as const
	);
	workers.push('nominatim');
	const worker = async (source: 'arcgis' | 'nominatim') => {
		while (index < selected.length) {
			const facility = selected[index++];
			if (!facility) break;
			try {
				const check =
					source === 'arcgis' ? await arcgisCheck(facility) : await nominatimCheck(facility);
				if (source === 'arcgis') arcgisCache.set(facility.id, check);
				else nominatimCache.set(facility.id, check);
			} catch (error) {
				console.error(
					`${source} ${facility.id}: ${error instanceof Error ? error.message : error}`
				);
			}
			completed++;
			if (completed % 100 === 0) {
				saveCache('arcgis', arcgisCache);
				saveCache('nominatim', nominatimCache);
				console.log(`${completed}/${selected.length} resolved`);
			}
			await sleep(source === 'nominatim' ? 1100 : 120);
		}
	};
	await Promise.all(workers.map((source) => worker(source)));
	saveCache('arcgis', arcgisCache);
	saveCache('nominatim', nominatimCache);
	console.log(`resolved ${completed}/${selected.length}`);
}

const ASK = { arcgis: arcgisCheck, nominatim: nominatimCheck, google: googleCheck };

async function runPerSite(source: keyof typeof ASK, targets: Facility[]) {
	const cache = force ? new Map<number, Check>() : loadCache(source);
	const queue = targets.filter((facility) => !cache.has(facility.id));
	const selected = limit > 0 ? queue.slice(0, limit) : queue;
	if (selected.length === 0) return;
	let index = 0;
	let completed = 0;
	let failed = 0;
	const worker = async () => {
		while (index < selected.length) {
			const facility = selected[index++];
			if (!facility) break;
			// Nominatim allows one request a second, counted from start to start.
			const pause = sleep(source === 'nominatim' ? 1100 : 120);
			try {
				cache.set(facility.id, await ASK[source](facility));
			} catch (error) {
				failed++;
				console.error(
					`${source} ${facility.id}: ${error instanceof Error ? error.message : error}`
				);
			}
			completed++;
			if (completed % 100 === 0) {
				saveCache(source, cache);
				console.log(`${source}: ${completed}/${selected.length} processed (${failed} failed)`);
			}
			await pause;
		}
	};
	const workers = source === 'nominatim' ? 1 : concurrency;
	await Promise.all(Array.from({ length: workers }, () => worker()));
	saveCache(source, cache);
	console.log(`${source}: ${cache.size} checked (${failed} failed)`);
}

function summarize(
	facilities: Facility[],
	caches: Map<Source, Map<number, Check>>
): LocationEntry[] {
	const entries: LocationEntry[] = [];
	const buildings = new Map<string, LonLat[]>();
	const campusKey = ({ country, operator, address }: Facility) =>
		`${country} ${operator} ${normalizeText(address)}`;
	for (const facility of facilities) {
		const key = campusKey(facility);
		buildings.set(key, [...(buildings.get(key) ?? []), facility.position]);
	}
	for (const facility of facilities) {
		// Two geocoders may put one address at both ends of a plot, still far better than a city.
		const isVague = facility.precision === 'city' || facility.precision === 'country';
		const agreeWithinM = isVague ? 300 : 100;
		// One address for a campus would put all of its buildings on the point of its gate.
		const isCampus = (buildings.get(campusKey(facility)) ?? []).some(
			(other) => distance(facility.position, other) > 50
		);
		const rawChecks = SOURCE_ORDER.map((source) => caches.get(source)?.get(facility.id))
			.filter((check): check is Check => Boolean(check))
			.map((check) => ({
				...check,
				matched:
					check.source === 'postcodes'
						? check.matched
						: check.matched &&
							addressMatches(
								facility.address,
								check.label ?? '',
								facility.city,
								facility.position,
								check.position
							)
			}));
		if (rawChecks.length === 0) continue;
		const checks = rawChecks.map((check) => ({
			...check,
			...(check.position
				? { distanceM: Math.round(distance(facility.position, check.position)) }
				: {})
		}));
		const addressChecks = checks.filter(
			(check): check is Check & { distanceM: number; position: LonLat } =>
				check.matched && check.level === 'address' && Boolean(check.position)
		);
		let cluster: (Check & { distanceM?: number; position: LonLat })[] = [];
		for (const candidate of addressChecks) {
			const group = addressChecks.filter(
				(other) => distance(candidate.position, other.position) <= agreeWithinM
			);
			if (new Set(group.map((check) => check.source)).size > 1 && group.length > cluster.length) {
				cluster = group;
			}
		}
		const consensusPosition: LonLat | undefined =
			cluster.length >= 2
				? round(
						[
							cluster.reduce((sum, check) => sum + (check.position?.[0] ?? 0), 0) / cluster.length,
							cluster.reduce((sum, check) => sum + (check.position?.[1] ?? 0), 0) / cluster.length
						],
						6
					)
				: undefined;
		const consensusDistance = consensusPosition
			? Math.round(distance(facility.position, consensusPosition))
			: undefined;
		const bestSingle = addressChecks.reduce<
			(Check & { distanceM: number; position: LonLat }) | undefined
		>(
			(best, check) =>
				!best || (check.distanceM ?? Infinity) < (best.distanceM ?? Infinity) ? check : best,
			undefined
		);
		const postcode = checks.find(
			(check) => check.matched && check.level === 'postcode' && check.position
		);
		let verdict: LocationEntry['verdict'] = 'unverified';
		if (
			consensusPosition &&
			consensusDistance !== undefined &&
			isReplaceable(facility) &&
			// Without a number two geocoders agree on the middle of a street or a district.
			requiredNumbers(facility.address).length > 0 &&
			consensusDistance > (isCampus && !isVague ? CAMPUS_M : 150)
		) {
			verdict = 'corrected';
		} else if (
			(consensusPosition && consensusDistance !== undefined && consensusDistance <= 250) ||
			(bestSingle && (bestSingle.distanceM ?? Infinity) <= 150) ||
			(postcode && (postcode.distanceM ?? Infinity) <= 1500)
		) {
			verdict = 'confirmed';
		} else if (
			(bestSingle && (bestSingle.distanceM ?? 0) > 500) ||
			(postcode && (postcode.distanceM ?? 0) > 3000)
		) {
			verdict = 'mismatch';
		} else if (consensusPosition && consensusDistance !== undefined && consensusDistance > 300) {
			verdict = 'mismatch';
		}
		const entry: LocationEntry = {
			id: facility.id,
			address: facility.address,
			position: facility.position,
			precision: facility.precision,
			locationSource: facility.locationSource,
			verdict,
			checks
		};
		if (verdict === 'corrected' && consensusPosition) {
			const sourceCheck =
				cluster.find((check) => check.source === 'census') ??
				cluster.find((check) => check.source === 'ban') ??
				cluster.find((check) => check.source === 'arcgis') ??
				cluster[0];
			if (sourceCheck) {
				entry.correction = {
					position: consensusPosition,
					precision: 'address',
					source: sourceCheck.url,
					accessed: sourceCheck.accessed
				};
			}
		}
		entries.push(entry);
	}
	return entries;
}

async function main() {
	const facilities = loadFacilities();
	forgetOldAddresses(facilities);
	if (!reportOnly) {
		await runCensus(facilities);
		await runBan(facilities);
		await runPostcodes(facilities);
	}

	const caches = new Map<Source, Map<number, Check>>();
	for (const source of SOURCE_ORDER) caches.set(source, loadCache(source));

	const lowPrecision = (facility: Facility) =>
		facility.precision === 'city' || facility.precision === 'country';
	const specialDirectoryMismatch = (facility: Facility) =>
		SPECIAL_COUNTRIES.has(facility.country) &&
		isReplaceable(facility) &&
		batchChecksFor(facility, caches).some(
			(check) =>
				check.matched &&
				check.level === 'address' &&
				check.position &&
				distance(facility.position, check.position) > 200
		);
	const priority = (facility: Facility) =>
		lowPrecision(facility) ? 0 : specialDirectoryMismatch(facility) ? 1 : 2;
	const arcgisTargets = facilities
		.filter((facility) => allChecksFor(facility, caches).length === 0)
		.sort((a, b) => priority(a) - priority(b) || a.country.localeCompare(b.country) || a.id - b.id);
	if (!reportOnly) {
		await runPending(arcgisTargets);
		caches.set('arcgis', loadCache('arcgis'));
		caches.set('nominatim', loadCache('nominatim'));
	}

	// A second opinion where it can decide something: a correction takes two geocoders that agree.
	if (!reportOnly) {
		const undecided = facilities.filter(
			(facility) =>
				lowPrecision(facility) ||
				(isReplaceable(facility) && isFarOff(facility, allChecksFor(facility, caches)))
		);
		await Promise.all([runPerSite('arcgis', undecided), runPerSite('nominatim', undecided)]);
		caches.set('arcgis', loadCache('arcgis'));
		caches.set('nominatim', loadCache('nominatim'));
	}

	if (GOOGLE_KEY && !reportOnly) {
		const googleTargets = facilities.filter(
			(facility) =>
				!hasConfirmedCheck(facility, allChecksFor(facility, caches)) &&
				!loadCache('google').has(facility.id)
		);
		await runPerSite('google', googleTargets);
		caches.set('google', loadCache('google'));
	}

	const entries = summarize(facilities, caches);
	const counts = entries.reduce<Record<string, number>>((sum, entry) => {
		sum[entry.verdict] = (sum[entry.verdict] ?? 0) + 1;
		return sum;
	}, {});
	mkdirSync(`${ROOT}data`, { recursive: true });
	writeFileSync(
		`${OUTPUT}.partial`,
		JSON.stringify(
			{
				generated: TODAY,
				entries
			},
			null,
			1
		)
	);
	renameSync(`${OUTPUT}.partial`, OUTPUT);
	console.log(
		`location checks: ${entries.length} sites, ${Object.entries(counts)
			.map(([key, value]) => `${key} ${value}`)
			.join(', ')}`
	);
}

await main();
