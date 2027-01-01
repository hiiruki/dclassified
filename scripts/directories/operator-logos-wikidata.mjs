// Finds official logos for operators still missing one from Wikidata: an exact label or alias
// match with a logo image property (P154), fetched as a raster thumbnail from Wikimedia Commons.
// Only exact name matches are used, so a shared word never attaches another company's mark.
//
// Run: node scripts/directories/operator-logos-wikidata.mjs [--workers=8]
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UA = 'dclassified-pipeline (+https://github.com/hiiruki/dclassified)';
const CACHE = 'pipeline/.cache/operator-logos/wikidata';
const SOURCE = 'pipeline/.cache/directories/logos-source';
const OUT = 'data/logos-official.json';
const TODAY = new Date().toISOString().slice(0, 10);
const args = process.argv.slice(2);
const workers = Number(args.find((a) => a.startsWith('--workers='))?.split('=')[1] ?? 8);
const top = Number(args.find((a) => a.startsWith('--top='))?.split('=')[1] ?? 0);
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const LEGAL = new Set(
	'ag aps as bv co corp corporation gmbh group inc incorporated international kg limited llc llp ltd nv oy plc pte pty sa sarl sas spa srl'.split(
		' '
	)
);
const EXTRA = new Set([
	'holding',
	'holdings',
	'company',
	'services',
	'solutions',
	'technologies',
	'technology'
]);
const REJECTED = new Set(['Bund']);
const rejected = new Set(
	existsSync('data/logos-rejected.json')
		? JSON.parse(readFileSync('data/logos-rejected.json', 'utf8')).entries.map((entry) => entry.key)
		: []
);
mkdirSync(CACHE, { recursive: true });
mkdirSync(SOURCE, { recursive: true });

const slugify = (name) =>
	name
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60) || 'operator';

function normalize(name) {
	return name
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
}
function core(name) {
	return normalize(name)
		.split(' ')
		.filter((word) => word && !LEGAL.has(word) && !EXTRA.has(word))
		.join(' ');
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function api(url, params) {
	const target = new URL(url);
	for (const [key, value] of Object.entries(params)) target.searchParams.set(key, String(value));
	for (let attempt = 0; attempt < 5; attempt++) {
		try {
			const response = await fetch(target, {
				headers: { 'user-agent': UA, accept: 'application/json' },
				signal: AbortSignal.timeout(25_000)
			});
			if (response.status === 429 || response.status >= 500)
				throw new Error(`HTTP ${response.status}`);
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return await response.json();
		} catch (error) {
			if (attempt === 4) throw error;
			await sleep(400 * 2 ** attempt + Math.random() * 250);
		}
	}
}

function loadTargets() {
	const index = JSON.parse(readFileSync('static/data/index.json', 'utf8'));
	const logos = JSON.parse(readFileSync('static/data/logos.json', 'utf8'));
	const existing = JSON.parse(readFileSync(OUT, 'utf8'));
	const existingNames = new Set(existing.entries.map((entry) => entry.name));
	const missing = index.operators.filter(
		(operator) => !logos[operator] && !existingNames.has(operator)
	);
	if (top <= 0) return missing;
	const counts = new Map();
	for (const file of readdirSync('static/data/details')) {
		if (!file.endsWith('.json')) continue;
		for (const record of JSON.parse(readFileSync(join('static/data/details', file), 'utf8'))) {
			if (record.removed) continue;
			const operator = record.operator?.[0]?.value;
			if (operator && !existingNames.has(operator))
				counts.set(operator, (counts.get(operator) ?? 0) + 1);
		}
	}
	return missing
		.sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || a.localeCompare(b))
		.slice(0, top);
}

async function processOperator(operator) {
	const hash = createHash('sha1').update(operator).digest('hex');
	const cacheFile = join(CACHE, `${hash}.json`);
	if (existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, 'utf8'));
	const own = normalize(operator);
	const ownCore = core(operator);
	const result = { operator, ok: false };
	try {
		const search = await api('https://www.wikidata.org/w/api.php', {
			action: 'wbsearchentities',
			search: operator,
			language: 'en',
			uselang: 'en',
			type: 'item',
			limit: 6,
			format: 'json',
			origin: '*'
		});
		const ids = (search.search ?? []).map((hit) => hit.id);
		if (ids.length === 0) {
			writeFileSync(cacheFile, JSON.stringify(result));
			return result;
		}
		const entities = await api('https://www.wikidata.org/w/api.php', {
			action: 'wbgetentities',
			ids: ids.join('|'),
			props: 'labels|aliases|claims',
			languages: 'en',
			format: 'json',
			origin: '*'
		});
		let best = null;
		for (const id of ids) {
			const entity = entities.entities?.[id];
			if (!entity) continue;
			const names = [
				entity.labels?.en?.value ?? '',
				...(entity.aliases?.en ?? []).map((alias) => alias.value ?? '')
			].filter(Boolean);
			let score = 0;
			for (const name of names) {
				if (normalize(name) === own) score = Math.max(score, 3);
				else if (ownCore && core(name) === ownCore) score = Math.max(score, 2);
			}
			if (score === 0) continue;
			const logo = entity.claims?.P154?.[0]?.mainsnak?.datavalue?.value;
			const website = entity.claims?.P856?.[0]?.mainsnak?.datavalue?.value;
			if (typeof logo !== 'string') continue;
			const choice = {
				id,
				logo,
				website: typeof website === 'string' ? website : undefined,
				score
			};
			if (
				!best ||
				choice.score > best.score ||
				(choice.score === best.score && choice.website && !best.website)
			)
				best = choice;
		}
		if (!best) {
			writeFileSync(cacheFile, JSON.stringify(result));
			return result;
		}
		const info = await api('https://commons.wikimedia.org/w/api.php', {
			action: 'query',
			titles: `File:${best.logo}`,
			prop: 'imageinfo',
			iiprop: 'url|mime',
			iiurlwidth: 512,
			format: 'json',
			origin: '*'
		});
		const page = Object.values(info.query?.pages ?? {})[0];
		const imageInfo = page?.imageinfo?.[0];
		const url = imageInfo?.thumburl ?? imageInfo?.url;
		if (!url) {
			writeFileSync(cacheFile, JSON.stringify(result));
			return result;
		}
		const image = await fetch(url, {
			headers: {
				'user-agent': UA,
				accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*'
			},
			signal: AbortSignal.timeout(25_000)
		});
		const mime = (image.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
		if (!image.ok || !EXT[mime]) {
			writeFileSync(cacheFile, JSON.stringify(result));
			return result;
		}
		const bytes = Buffer.from(await image.arrayBuffer());
		if (bytes.length < 300 || bytes.length > 3_000_000) {
			writeFileSync(cacheFile, JSON.stringify(result));
			return result;
		}
		const key = `${slugify(operator)}-wikidata`;
		writeFileSync(join(SOURCE, `${key}.${EXT[mime]}`), bytes);
		result.ok = true;
		result.entry = {
			key,
			name: operator,
			page: `https://www.wikidata.org/wiki/${best.id}`,
			logo: url,
			path: `/logos/operators/${key}.webp`,
			color: `/logos/color/${key}.webp`
		};
		result.wikidata = best.id;
		result.commons = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(best.logo)}`;
	} catch {
		// Retry on the next run; last failure is cached as an empty result only after an answer.
	}
	writeFileSync(cacheFile, JSON.stringify(result));
	return result;
}

const targets = loadTargets();
console.log(`${targets.length} missing operators to check on Wikidata`);
let next = 0;
let done = 0;
let found = 0;
const successes = [];
await Promise.all(
	Array.from({ length: workers }, async () => {
		for (;;) {
			const operator = targets[next++];
			if (!operator) return;
			const result = await processOperator(operator);
			done++;
			if (result.ok && result.entry) {
				found++;
				successes.push(result.entry);
			}
			if (done % 100 === 0) console.log(`${done}/${targets.length}: ${found} logos`);
		}
	})
);
const existing = JSON.parse(readFileSync(OUT, 'utf8'));
const byKey = new Map(existing.entries.map((entry) => [entry.key, entry]));
for (const file of readdirSync(CACHE)) {
	if (!file.endsWith('.json')) continue;
	try {
		const saved = JSON.parse(readFileSync(join(CACHE, file), 'utf8'));
		if (
			saved.ok &&
			saved.entry &&
			!REJECTED.has(saved.entry.name) &&
			!rejected.has(saved.entry.key)
		)
			byKey.set(saved.entry.key, saved.entry);
	} catch {
		// Ignore a partial cache file.
	}
}
const entries = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
writeFileSync(
	OUT,
	`${JSON.stringify({ source: existing.source, accessed: TODAY, entries }, null, 1)}\n`
);
console.log(
	`${entries.length} official operator logos written to ${OUT} (${successes.length} new from Wikidata)`
);
