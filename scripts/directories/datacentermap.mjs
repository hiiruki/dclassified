// Crawls Data Center Map country, state and market pages with Chromium and writes
// data/directories/datacentermap.json. Run by hand: node scripts/directories/datacentermap.mjs
// The crawl resumes from pipeline/.cache/directories/datacentermap.jsonl.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { createCountryLocator } from '../../pipeline/country.ts';
import { fetchCountries } from '../../pipeline/fetch.ts';

const CACHE = 'pipeline/.cache/directories/';
const OUT = `${CACHE}datacentermap.jsonl`;
const base = 'https://www.datacentermap.com';
mkdirSync(CACHE, { recursive: true });
const known = new Map();
if (existsSync(OUT)) {
	for (const line of readFileSync(OUT, 'utf8').split('\n')) {
		if (!line) continue;
		try {
			const o = JSON.parse(line);
			if (!o.error && o.path && !o.path.startsWith('/datacenters/')) known.set(o.path, o);
		} catch {}
	}
	writeFileSync(OUT, `${[...known.values()].map((o) => JSON.stringify(o)).join('\n')}\n`);
}
const b = await chromium.launch({ channel: 'chromium' });
const save = (o) => appendFileSync(OUT, `${JSON.stringify(o)}\n`);
const CONC = 10;
const VIEWS = 45;
let views = 0;
let fetched = 0;
const t0 = Date.now();
const log = (...a) => console.log(`${Math.round((Date.now() - t0) / 1000)}s`, ...a);

async function runWorker(queue, results) {
	let ctx;
	let page;
	const start = async () => {
		if (ctx) await ctx.close().catch(() => {});
		ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
		page = await ctx.newPage();
		views = 0;
	};
	await start();
	while (queue.length) {
		const path = queue.shift();
		if (known.has(path)) {
			results.push([path, known.get(path)]);
			continue;
		}
		let ok = false;
		for (let attempt = 0; attempt < 6 && !ok; attempt++) {
			try {
				if (views >= VIEWS) await start();
				await page.goto(base + path, { waitUntil: 'domcontentloaded', timeout: 60000 });
				views++;
				await page.waitForFunction(
					() =>
						!!document.querySelector('#__NEXT_DATA__') || /Page View Limit/.test(document.title),
					null,
					{ timeout: 25000 }
				);
				const title = await page.title();
				if (/Page View Limit/i.test(title)) {
					await start();
					continue;
				}
				const data = await page.evaluate(() => {
					const pp = JSON.parse(document.querySelector('#__NEXT_DATA__').textContent).props
						.pageProps;
					const md = pp.mapdata || {};
					return {
						title: pp.pageTitle,
						dcs: md.dcs ?? null,
						geos: md.geos ?? null,
						stats: md.statistics ?? null
					};
				});
				const o = { path, ...data };
				save(o);
				known.set(path, o);
				results.push([path, o]);
				ok = true;
				fetched++;
				if (fetched % 100 === 0)
					log('fetched', fetched, 'known', known.size, 'queue', queue.length);
			} catch (e) {
				if (attempt >= 5) log('FAIL', path, String(e.message).slice(0, 80));
				else {
					await page.waitForTimeout(1000 + attempt * 1500);
					try {
						await start();
					} catch {}
				}
			}
		}
	}
	await ctx?.close().catch(() => {});
}

const rootPath = '/datacenters/';
let root = known.get(rootPath);
if (!root) {
	const ctx = await b.newContext();
	const p = await ctx.newPage();
	await p.goto(base + rootPath, { waitUntil: 'domcontentloaded', timeout: 60000 });
	await p.waitForFunction(() => !!document.querySelector('#__NEXT_DATA__'), null, {
		timeout: 25000
	});
	root = await p.evaluate(() => {
		const pp = JSON.parse(document.querySelector('#__NEXT_DATA__').textContent).props.pageProps;
		const md = pp.mapdata || {};
		return {
			path: '/datacenters/',
			title: pp.pageTitle,
			dcs: md.dcs ?? null,
			geos: md.geos ?? [],
			stats: md.statistics ?? null
		};
	});
	save(root);
	known.set(rootPath, root);
	await ctx.close();
}
let queue = (root.geos ?? []).map((g) => `/${g.properties?.link}/`).filter((p) => p !== '//');
log('countries', queue.length);
let level = 1;
const expanded = new Set(['/datacenters/']);
while (queue.length) {
	const batch = queue;
	queue = [];
	const results = [];
	await Promise.all(Array.from({ length: CONC }, () => runWorker(batch, results)));
	for (const [path, d] of results) {
		if (expanded.has(path)) continue;
		expanded.add(path);
		for (const g of d.geos ?? []) {
			const link = g.properties?.link;
			if (link) queue.push(`${path}${link}/`);
		}
	}
	log('level', level, 'done; next', queue.length, 'known', known.size);
	level++;
}
log('TOTAL pages', known.size, 'fetched now', fetched);
await b.close();

// The map pages repeat a facility across markets, so one entry per id.
const feats = new Map();
for (const o of known.values()) for (const f of o.dcs ?? []) feats.set(f.properties.id, f);
const locate = createCountryLocator(await fetchCountries(true));
const clean = (s) =>
	typeof s === 'string'
		? s
				.normalize('NFC')
				.replace(/[\p{Cc}\s]+/gu, ' ')
				.trim()
		: '';
const entries = [];
for (const f of feats.values()) {
	const p = f.properties;
	if (!['Facility', 'Multi-Tenant Building'].includes(p.listingtype)) continue;
	const [lon, lat] = f.geometry?.coordinates ?? [];
	if (typeof lat !== 'number' || typeof lon !== 'number') continue;
	const name = clean(p.name);
	if (!name || !p.url || !/^\/[\w\-/]+$/.test(p.url)) continue;
	const country = locate([lon, lat]);
	if (!country) continue;
	const operator = clean(p.companyname) || undefined;
	const city = clean(p.city) || undefined;
	const address = [clean(p.address), city, clean(p.postal)].filter(Boolean).join(', ') || undefined;
	const description = clean(p.oneliner) || undefined;
	const photo =
		p.thumbnail && /^[a-z0-9-]+$/.test(p.companylink ?? '')
			? `https://static.datacentermap.com/company/${p.companylink}/datacenter${p.id}/${encodeURIComponent(p.thumbnail)}`
			: undefined;
	entries.push({
		key: String(p.id),
		url: `https://www.datacentermap.com${p.url}`,
		name,
		...(operator && { operator }),
		...(address && { address }),
		...(city && { city }),
		country,
		position: [Number(lon.toFixed(6)), Number(lat.toFixed(6))],
		...(description && { description }),
		...(photo && { photos: [photo] })
	});
}
entries.sort((a, b) => Number(a.key) - Number(b.key));
const out = {
	source: 'https://www.datacentermap.com/datacenters/',
	accessed: new Date().toISOString().slice(0, 10),
	entries
};
writeFileSync('data/directories/datacentermap.json', `${JSON.stringify(out)}\n`);
console.log('entries', entries.length, 'skipped', feats.size - entries.length);
