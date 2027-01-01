// Finds official logos for operators still missing one from Wikidata: an item with exactly the
// operator's name, in a country where the operator has a site, and a logo image (P154) on Wikimedia
// Commons. Only exact names are used, so a shared word never attaches another company's mark. A match
// without a logo gives its official website (P856) to operator-logos.mjs, in websites.json.
//
// Run: node scripts/directories/operator-logos-wikidata.mjs
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const WEBSITES = 'pipeline/.cache/operator-logos/websites.json';
const SOURCE = 'pipeline/.cache/directories/logos-source';
const OUT = 'data/logos-official.json';
const LANGUAGES = ['en', 'mul', 'de', 'fr', 'es', 'pt', 'it', 'nl', 'zh', 'ja', 'ru', 'ko'];
const NAMES_PER_QUERY = 40;
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };
const LEGAL =
	/[\s,]+(ab|ag|a\/s|as|aps|b\.?v\.?|co\.?|corp\.?|corporation|gmbh|inc\.?|kg|limited|llc|ltd\.?|n\.?v\.?|oyj?|plc|pte\.?|pty\.?|s\.?a\.?|s\.?a\.?s\.?|s\.?r\.?l\.?|s\.?p\.?a\.?)$/i;

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
mkdirSync(SOURCE, { recursive: true });

const slugify = (name) =>
	name
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60);

/** The name as written and without its legal form, which Wikidata labels leave out. */
function spellings(name) {
	const names = new Set([name]);
	for (let short = name; LEGAL.test(short); names.add(short)) short = short.replace(LEGAL, '');
	return [...names].filter((value) => value.length >= 3);
}

/** One request at a time; waits as long as the server asks. */
async function request(url, options) {
	for (let attempt = 0; attempt < 6; attempt++) {
		const response = await fetch(url, {
			...options,
			headers: { 'user-agent': UA, ...options?.headers },
			signal: AbortSignal.timeout(70_000)
		});
		if (response.ok) return response;
		if (response.status !== 429 && response.status < 500)
			throw new Error(`HTTP ${response.status} for ${url}`);
		await sleep(
			1000 * Math.max(Number(response.headers.get('retry-after')) || 0, 5 * (attempt + 1))
		);
	}
	throw new Error(`No answer from ${url}`);
}

const index = readJson('static/data/index.json');
const logos = readJson('static/data/logos.json');
const catalog = readJson(OUT);
const rejected = new Set(readJson('data/logos-rejected.json').entries.map((entry) => entry.key));
const known = new Set(catalog.entries.map((entry) => entry.name));
const operatorOf = new Map(index.sites.map((site) => [site[0], index.operators[site[2]]]));
const countries = new Map();
for (const file of readdirSync('static/data/details'))
	for (const record of readJson(join('static/data/details', file))) {
		const operator = operatorOf.get(record.id);
		if (operator && !logos[operator] && !known.has(operator))
			countries.set(operator, (countries.get(operator) ?? new Set()).add(record.country));
	}

const operatorsOf = new Map();
for (const operator of countries.keys())
	for (const name of spellings(operator))
		operatorsOf.set(name, [...(operatorsOf.get(name) ?? []), operator]);
const names = [...operatorsOf.keys()];
console.log(`${countries.size} missing operators to check on Wikidata`);

const matches = new Map();
for (let start = 0; start < names.length; start += NAMES_PER_QUERY) {
	const values = names
		.slice(start, start + NAMES_PER_QUERY)
		.flatMap((name) => LANGUAGES.map((language) => `${JSON.stringify(name)}@${language}`))
		.join(' ');
	// Names first, in this order: the service's own plan walks every labelled item and times out.
	const query = `SELECT DISTINCT ?name ?item ?code ?logo ?website WHERE {
		hint:Query hint:optimizer "None" .
		VALUES ?name { ${values} }
		{ ?item rdfs:label ?name } UNION { ?item skos:altLabel ?name }
		?item wdt:P17 ?country . ?country wdt:P297 ?code .
		OPTIONAL { ?item wdt:P154 ?logo } OPTIONAL { ?item wdt:P856 ?website }
		FILTER(BOUND(?logo) || BOUND(?website))
	}`;
	const response = await request('https://query.wikidata.org/sparql', {
		method: 'POST',
		headers: {
			accept: 'application/sparql-results+json',
			'content-type': 'application/x-www-form-urlencoded'
		},
		body: new URLSearchParams({ query })
	});
	for (const row of (await response.json()).results.bindings)
		for (const operator of operatorsOf.get(row.name.value) ?? []) {
			if (!countries.get(operator).has(row.code.value)) continue;
			const match = matches.get(operator);
			if (!match || (!match.logo && row.logo))
				matches.set(operator, {
					item: row.item.value.split('/').pop(),
					logo: row.logo?.value,
					website: row.website?.value
				});
		}
	await sleep(1000);
}

const websites = existsSync(WEBSITES) ? readJson(WEBSITES) : {};
let found = 0;
for (const [operator, { item, logo, website }] of matches) {
	const key = `${slugify(operator)}-wikidata`;
	if (rejected.has(key)) continue;
	if (!logo) {
		if (website && !websites[operator]?.logo) websites[operator] = website;
		continue;
	}
	const thumbnail = `${logo.replace(/^http:/, 'https:')}?width=512`;
	const image = await request(thumbnail).catch(() => null);
	const ext = EXT[(image?.headers.get('content-type') ?? '').split(';')[0]];
	if (!ext) continue;
	writeFileSync(join(SOURCE, `${key}.${ext}`), Buffer.from(await image.arrayBuffer()));
	catalog.entries.push({
		key,
		name: operator,
		page: `https://www.wikidata.org/wiki/${item}`,
		logo: thumbnail,
		path: `/logos/operators/${key}.webp`,
		color: `/logos/color/${key}.webp`
	});
	found++;
	await sleep(1000);
}
writeFileSync(WEBSITES, JSON.stringify(websites, null, 1));
const entries = [...new Map(catalog.entries.map((entry) => [entry.key, entry])).values()].sort(
	(a, b) => a.key.localeCompare(b.key)
);
writeFileSync(
	OUT,
	`${JSON.stringify({ source: catalog.source, accessed: new Date().toISOString().slice(0, 10), entries }, null, 1)}\n`
);
console.log(`${found} logos and ${Object.keys(websites).length} websites from Wikidata`);
