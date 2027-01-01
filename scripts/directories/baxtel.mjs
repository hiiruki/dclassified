// Crawls Baxtel facility pages and writes data/directories/baxtel.json.
// Run by hand: node scripts/directories/baxtel.mjs
// The crawl resumes from pipeline/.cache/directories/baxtel.jsonl.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createCountryLocator } from '../../pipeline/country.ts';
import { fetchCountries } from '../../pipeline/fetch.ts';

const CACHE = 'pipeline/.cache/directories/';
const OUT = `${CACHE}baxtel.jsonl`;
const COMPANIES = `${CACHE}baxtel-companies.json`;
const PHOTOS = `${CACHE}baxtel-photos.jsonl`;
const SITEMAP = `${CACHE}baxtel-sitemap.xml`;
mkdirSync(CACHE, { recursive: true });

if (!existsSync(SITEMAP)) {
	const res = await fetch('https://baxtel.com/sitemap.xml.gz', {
		headers: {
			'user-agent':
				'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
		}
	});
	if (!res.ok) throw new Error(`sitemap answered ${res.status}`);
	writeFileSync(SITEMAP, gunzipSync(Buffer.from(await res.arrayBuffer())));
}

const UAS = [
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0'
];
const known = new Map();
if (existsSync(OUT)) {
	for (const line of readFileSync(OUT, 'utf8').split('\n')) {
		if (!line) continue;
		try {
			const o = JSON.parse(line);
			if (!o.error && 'details' in o) known.set(o.slug, o);
		} catch {}
	}
	writeFileSync(OUT, `${[...known.values()].map((o) => JSON.stringify(o)).join('\n')}\n`);
}
const companies = existsSync(COMPANIES) ? JSON.parse(readFileSync(COMPANIES, 'utf8')) : {};
const decode = (s) =>
	s
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;/g, "'")
		.replace(/&amp;/g, '&')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&nbsp;/g, ' ')
		.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
		.replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function page(url, tries = 4) {
	for (let i = 0; i < tries; i++) {
		try {
			const r = await fetch(url, {
				headers: {
					'user-agent': UAS[(Math.random() * UAS.length) | 0],
					accept: 'text/html',
					'accept-language': 'en-US,en;q=0.9'
				},
				signal: AbortSignal.timeout(30000)
			});
			if (r.status === 429 || r.status >= 500) {
				await sleep(2000 * (i + 1) + Math.random() * 2000);
				continue;
			}
			if (!r.ok) throw new Error(`HTTP ${r.status}`);
			return await r.text();
		} catch (e) {
			if (i === tries - 1) throw e;
			await sleep(1000 + i * 1500);
		}
	}
	throw new Error('retries');
}
function textLines(h) {
	return decode(
		h
			.replace(/<script[\s\S]*?<\/script>/g, ' ')
			.replace(/<style[\s\S]*?<\/style>/g, ' ')
			.replace(/<[^>]+>/g, '\n')
	)
		.split('\n')
		.map((s) => s.replace(/\s+/g, ' ').trim())
		.filter(Boolean);
}
function field(lines, label) {
	const i = lines.findIndex((l) => l === label || l.toLowerCase() === `${label.toLowerCase()}:`);
	if (i < 0) {
		const j = lines.findIndex((l) => l.startsWith(`${label}:`));
		if (j < 0) return null;
		const value = lines[j].slice(label.length + 1).trim();
		return value || lines[j + 1] || null;
	}
	const value = lines[i + 1];
	return value && !/^(Request Dataset|Interested in this information|Contact us)$/.test(value)
		? value
		: null;
}
function parse(slug, h) {
	const title = decode(/<meta property="og:title"[^>]*content="([^"]*)"/.exec(h)?.[1] ?? '')
		.replace(/\s+Data Center\s*$/, '')
		.trim();
	const center = /data-maps--spatial-map-center-value="\[(-?[\d.]+),\s*(-?[\d.]+)\]"/.exec(h);
	if (!title || !center) return null;
	const op = /Operated by:[\s\S]{0,800}?href="\/data-centers\/([a-z0-9-]+)"/.exec(h)?.[1] ?? null;
	const badge = /<span class=['"]badge[^'"]*['"][^>]*>([\s\S]{0,700}?)<\/span>/.exec(h);
	const statusText = badge
		? decode(badge[1].replace(/<[^>]+>/g, ' '))
				.replace(/\s+/g, ' ')
				.trim()
		: '';
	const status =
		/(Operational|Under Construction|Planned|Proposed|Decommissioned|Demolished)/i.exec(
			statusText
		)?.[1] ?? null;
	const addrM = /Street Address[\s\S]{0,1200}?<\/span><\/span>([\s\S]{0,160}?)<\/span>/.exec(h);
	const addr = addrM
		? decode(addrM[1].replace(/<[^>]+>/g, ' '))
				.replace(/\s+/g, ' ')
				.trim()
				.replace(/^[,\s]+/, '')
		: null;
	const descM = /class="[^"]*\btrix-content\b[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(h);
	const description = descM
		? decode(descM[1].replace(/<[^>]+>/g, ' '))
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 1200)
		: null;
	const lines = textLines(h);
	const yearRaw = field(lines, 'Year Built');
	const year = /^(19|20)\d{2}$/.test(yearRaw ?? '') ? Number(yearRaw) : null;
	const pueRaw = field(lines, 'PUE');
	const pue = pueRaw && /^\d+(\.\d+)?$/.test(pueRaw) ? Number(pueRaw) : null;
	const utility = field(lines, 'Utility Provider');
	const lot = field(lines, 'Lot Size');
	const ownership = field(lines, 'Ownership');
	const details = { year, pue, utility, lot, ownership, description };
	const has = Object.values(details).some((v) => v !== null && v !== '');
	return {
		slug,
		name: title,
		operatorSlug: op,
		status,
		addressArea: addr,
		lon: Number(center[1]),
		lat: Number(center[2]),
		details: has ? details : null
	};
}

const urls = [
	...new Set([...readFileSync(SITEMAP, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]))
].filter((u) => /^https:\/\/baxtel\.com\/data-center\/[^/]+\/?$/.test(u));
console.log('facility urls', urls.length, 'known', known.size);
let fetched = 0;
let i = 0;
let errors = 0;
const t0 = Date.now();
const workers = Array.from({ length: 40 }, async () => {
	while (i < urls.length) {
		const url = urls[i++];
		const slug = url.replace(/\/$/, '').split('/').pop();
		if (known.has(slug)) continue;
		try {
			const h = await page(url);
			const o = parse(slug, h);
			if (!o) {
				errors++;
				continue;
			}
			appendFileSync(OUT, `${JSON.stringify(o)}\n`);
			known.set(slug, o);
			fetched++;
			if (fetched % 300 === 0)
				console.log(
					'fetched',
					fetched,
					'known',
					known.size,
					'of',
					urls.length,
					`${Math.round(fetched / ((Date.now() - t0) / 1000))}/s`
				);
		} catch {
			errors++;
		}
	}
});
await Promise.all(workers);
const slugs = [...new Set([...known.values()].map((o) => o.operatorSlug).filter(Boolean))].filter(
	(s) => !(s in companies)
);
console.log('companies to fetch', slugs.length);
let ci = 0;
await Promise.all(
	Array.from({ length: 12 }, async () => {
		while (ci < slugs.length) {
			const s = slugs[ci++];
			try {
				const h = await page(`https://baxtel.com/data-centers/${s}`);
				const h1 = decode(/<h1[^>]*>([\s\S]{0,200}?)<\/h1>/.exec(h)?.[1] ?? '')
					.replace(/<[^>]+>/g, ' ')
					.replace(/\s+/g, ' ')
					.trim();
				companies[s] = h1 || s;
			} catch {
				companies[s] = s;
			}
		}
	})
);
writeFileSync(COMPANIES, JSON.stringify(companies));
console.log(
	'DONE fetched',
	fetched,
	'known',
	known.size,
	'errors',
	errors,
	'companies',
	Object.keys(companies).length
);

// The photo gallery of each kept facility. A second pass: the first crawl reads facts only.
const photosOf = new Map();
if (existsSync(PHOTOS)) {
	for (const line of readFileSync(PHOTOS, 'utf8').split('\n')) {
		if (!line) continue;
		try {
			const o = JSON.parse(line);
			if (Array.isArray(o.photos)) photosOf.set(o.slug, o.photos);
		} catch {}
	}
}
const STATUS = {
	Operational: 'operating',
	'Under Construction': 'construction',
	Construction: 'construction',
	Planned: 'planned',
	Proposed: 'planned'
};
const photoQueue = [...known.values()]
	.filter((o) => STATUS[o.status] && !photosOf.has(o.slug))
	.map((o) => o.slug);
if (photoQueue.length > 0) {
	console.log('photos to fetch', photoQueue.length);
	let pi = 0;
	let photoFetched = 0;
	await Promise.all(
		Array.from({ length: 30 }, async () => {
			while (pi < photoQueue.length) {
				const slug = photoQueue[pi++];
				try {
					const html = await page(`https://baxtel.com/data-center/${slug}`);
					const pattern = new RegExp(
						`https://cdn\\.baxtel\\.com/data-center/${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/photos/[^"'\\s<>\\\\]+`,
						'g'
					);
					const photos = [...new Set([...html.matchAll(pattern)].map((m) => m[0]))].slice(0, 12);
					appendFileSync(PHOTOS, `${JSON.stringify({ slug, photos })}\n`);
					photosOf.set(slug, photos);
					photoFetched++;
					if (photoFetched % 200 === 0)
						console.log('photos', photoFetched, 'of', photoQueue.length);
				} catch {}
			}
		})
	);
}

const locate = createCountryLocator(await fetchCountries(true));
const clean = (s) =>
	typeof s === 'string'
		? s
				.normalize('NFC')
				.replace(/[\p{Cc}\s]+/gu, ' ')
				.trim()
		: '';
const entries = [];
for (const o of known.values()) {
	const status = STATUS[o.status];
	if (!status) continue;
	if (typeof o.lat !== 'number' || typeof o.lon !== 'number') continue;
	const name = clean(o.name);
	if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(o.slug)) continue;
	const country = locate([o.lon, o.lat]);
	if (!country) continue;
	const operator = clean(companies[o.operatorSlug]) || undefined;
	const area = clean(o.addressArea);
	const cityMatch = /^([^,\d][^,]*), /.exec(area);
	const city = cityMatch ? cityMatch[1].trim() : undefined;
	const d = o.details ?? {};
	const year = Number.isInteger(d.year) && d.year >= 1800 && d.year <= 2100 ? d.year : undefined;
	const pue = typeof d.pue === 'number' && d.pue > 0 && d.pue <= 10 ? d.pue : undefined;
	const utility = clean(d.utility).slice(0, 200) || undefined;
	const lotSize = clean(d.lot).slice(0, 200) || undefined;
	const description = clean(d.description).slice(0, 1200) || undefined;
	const photos = (photosOf.get(o.slug) ?? []).filter((url) =>
		/^https:\/\/cdn\.baxtel\.com\/data-center\/[a-z0-9-]+\/photos\/[^\s"<>\x27]+$/.test(url)
	);
	entries.push({
		key: o.slug,
		url: `https://baxtel.com/data-center/${o.slug}`,
		name,
		...(operator && { operator }),
		...(city && { city }),
		country,
		position: [Number(o.lon.toFixed(6)), Number(o.lat.toFixed(6))],
		status,
		...(year && { yearBuilt: year }),
		...(pue && { pue }),
		...(utility && { utility }),
		...(lotSize && { lotSize }),
		...(description && { description }),
		...(photos.length > 0 && { photos })
	});
}
entries.sort((a, b) => a.key.localeCompare(b.key));
const out = {
	source: 'https://baxtel.com/sitemap.xml.gz',
	accessed: new Date().toISOString().slice(0, 10),
	entries
};
writeFileSync('data/directories/baxtel.json', `${JSON.stringify(out)}\n`);
console.log('entries', entries.length);
