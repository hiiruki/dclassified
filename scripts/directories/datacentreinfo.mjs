// Crawls datacentreinfo.com's facility pages, places each one with OpenStreetMap's geocoder and
// writes data/directories/datacentreinfo.json.
// Run by hand: node scripts/directories/datacentreinfo.mjs
// The crawl resumes from pipeline/.cache/directories/datacentreinfo.jsonl and the geocoder from
// pipeline/.cache/directories/datacentreinfo-geocode.json. `--build-only` skips both fetches.
// Cloudflare rate-limits a plain IP quickly; set DCI_PROXIES to a file of `ip:port` HTTP proxies
// (one per line) to fetch through them instead of a browser.
import { execFile } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';

const run = promisify(execFile);
const CACHE = 'pipeline/.cache/directories/';
const CRAWL = `${CACHE}datacentreinfo.jsonl`;
const GEOCODE = `${CACHE}datacentreinfo-geocode.json`;
const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
mkdirSync(CACHE, { recursive: true });
const buildOnly = process.argv.includes('--build-only');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const decode = (s) =>
	s
		.replace(/<script[\s\S]*?<\/script>/gi, '')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|li|div|dd|dt|h\d)>/gi, '\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&#39;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.split('\n')
		.map((line) => line.replace(/\s+/g, ' ').trim())
		.filter(Boolean);

function jsonLd(html) {
	const out = [];
	for (const match of html.matchAll(
		/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi
	)) {
		try {
			out.push(JSON.parse(match[1]));
		} catch {}
	}
	return out.flatMap((item) => item['@graph'] ?? [item]);
}

function defList(html, className) {
	const match = html.match(new RegExp(`<dl[^>]*class="${className}"[^>]*>([\\s\\S]*?)</dl>`, 'i'));
	if (!match) return {};
	const out = {};
	for (const pair of match[1].matchAll(/<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi)) {
		const label = decode(pair[1]).join(' ');
		const link = pair[2].match(/href="([^"]+)"/);
		const value = decode(pair[2]).join(' ');
		if (label) out[label] = link ? { value, href: link[1] } : value;
	}
	return out;
}

function parse(html, url) {
	const graphs = jsonLd(html);
	const title = html.match(/<title>([^<]*)/i)?.[1] ?? '';
	if (/Just a moment|Unusual activity detected|Attention Required|Error 1015/i.test(title)) {
		return null;
	}
	const place = graphs.find((node) => node?.['@type'] === 'Place');
	const slug = new URL(url).pathname.split('/').filter(Boolean).pop();
	if (!place) {
		const isArticle = graphs.some((node) =>
			['Article', 'NewsArticle', 'BlogPosting'].includes(node?.['@type'])
		);
		return { kind: isArticle ? 'article' : 'other', url, slug, title };
	}
	const facts = defList(html, 'facts');
	const prose = html.match(/<div[^>]*class="prose"[^>]*>([\s\S]*?)<\/div>/i);
	const paragraphs = prose
		? [...prose[1].matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
				.map((p) => decode(p[1]).join(' '))
				.filter(Boolean)
		: [];
	const panels = {};
	for (const match of html.matchAll(
		/<div[^>]*class="panel-body"[^>]*id="panel-([a-z]+)"[^>]*>([\s\S]*?)<\/div>/gi
	)) {
		panels[match[1]] = [...match[2].matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)]
			.map((item) => decode(item[1]).join(' '))
			.filter(Boolean);
	}
	const buttons = new Map();
	for (const match of html.matchAll(
		/<a[^>]*class="btn[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
	)) {
		const text = decode(match[2])
			.join(' ')
			.replace(/\s*↗\s*$/, '');
		if (match[1] && !buttons.has(match[1])) buttons.set(match[1], text);
	}
	const props = {};
	for (const { name, value } of place.additionalProperty ?? []) {
		if (name && value !== undefined) props[name] = String(value);
	}
	const verified = html.match(/<p[^>]*class="verified"[^>]*>([\s\S]*?)<\/p>/i);
	const string = (entry) => (typeof entry === 'string' ? entry : entry?.value);
	return {
		kind: 'place',
		url,
		slug,
		name: place.name,
		operator: string(facts.Provider),
		address: place.address?.streetAddress ?? string(facts.Address),
		locality: place.address?.addressLocality,
		regionName: place.address?.addressRegion,
		countryName: place.address?.addressCountry,
		status: string(facts.Status) ?? props.Availability,
		tier: string(facts.Tier) ?? props.Tier,
		opened: string(facts.Opened),
		props,
		description: paragraphs.join('\n\n'),
		short: place.description,
		panels,
		buttons: [...buttons].map(([href, text]) => ({ href, text })),
		verified: verified ? decode(verified[1]).join(' ') : undefined
	};
}

const pages = async () => {
	const response = await fetch('https://datacentreinfo.com/sitemap.xml', {
		headers: { 'user-agent': UA }
	});
	if (!response.ok) throw new Error(`sitemap answered ${response.status}`);
	const xml = await response.text();
	const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
	return [...new Set(urls)].filter((url) => {
		const path = new URL(url).pathname;
		return (
			!path.startsWith('/providers/') &&
			path !== '/' &&
			!path.startsWith('/datacentres/') &&
			!path.startsWith('/tools/') &&
			path !== '/news/' &&
			path !== '/blog/' &&
			path !== '/providers/'
		);
	});
};

if (!buildOnly) {
	const urls = await pages();
	const done = new Set();
	if (existsSync(CRAWL)) {
		for (const line of readFileSync(CRAWL, 'utf8').split('\n')) {
			if (!line) continue;
			try {
				const item = JSON.parse(line);
				if (item.ok && (item.kind === 'place' || item.kind === 'article')) done.add(item.url);
			} catch {}
		}
	}
	const queue = urls.filter((url) => !done.has(url));
	console.log('pages', urls.length, 'done', done.size, 'queue', queue.length);
	const proxyFile = process.env.DCI_PROXIES;
	const proxies =
		proxyFile && existsSync(proxyFile)
			? readFileSync(proxyFile, 'utf8')
					.split('\n')
					.map((line) => line.trim())
					.filter(Boolean)
			: [];
	let browser;
	let page;
	if (proxies.length === 0) {
		const brave = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';
		browser = await chromium.launchPersistentContext(`${CACHE}datacentreinfo-profile`, {
			executablePath: existsSync(brave) ? brave : undefined,
			headless: false,
			args: ['--disable-blink-features=AutomationControlled', '--no-first-run'],
			viewport: { width: 1280, height: 900 }
		});
		await browser.addInitScript(() => {
			Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
		});
		page = browser.pages()[0] ?? (await browser.newPage());
	}
	let proxyIndex = 0;
	const failure = new Map();
	let fetched = 0;
	const fetchHtml = async (url) => {
		if (proxies.length === 0) {
			await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
			for (let i = 0; i < 15; i++) {
				const title = await page.title().catch(() => '');
				if (!/Just a moment|Unusual activity|Attention Required|Error 1015/i.test(title)) {
					return page.content().catch(() => null);
				}
				await sleep(1500);
			}
			return null;
		}
		for (let attempt = 0; attempt < proxies.length; attempt++) {
			const proxy = proxies[proxyIndex++ % proxies.length];
			if ((failure.get(proxy) ?? 0) >= 3) continue;
			try {
				const { stdout } = await run(
					'curl',
					[
						'-sS',
						'-m',
						'20',
						'--connect-timeout',
						'6',
						'-x',
						`http://${proxy}`,
						'-A',
						UA,
						'--compressed',
						url
					],
					{ maxBuffer: 1 << 25 }
				);
				if (/<title>[^<]*Data Centre Info<\/title>/i.test(stdout)) return stdout;
			} catch {}
			failure.set(proxy, (failure.get(proxy) ?? 0) + 1);
		}
		return null;
	};
	for (const url of queue) {
		const html = await fetchHtml(url);
		if (!html) continue;
		const parsed = parse(html, url);
		if (!parsed || parsed.kind === 'other') continue;
		appendFileSync(CRAWL, `${JSON.stringify({ ...parsed, ok: true })}\n`);
		fetched++;
		if (fetched % 25 === 0) console.log('fetched', fetched, 'left', queue.length - fetched);
		await sleep(proxies.length === 0 ? 800 : 150);
	}
	await browser?.close();
	if (proxies.length === 0 && fetched === 0) {
		throw new Error(
			'No page passed the challenge. Run again from another network or set DCI_PROXIES.'
		);
	}
}

if (!existsSync(CRAWL)) {
	throw new Error(`Missing ${CRAWL}. Crawl first or restore the cache.`);
}
const places = new Map();
for (const line of readFileSync(CRAWL, 'utf8').split('\n')) {
	if (!line) continue;
	try {
		const item = JSON.parse(line);
		if (item.ok && item.kind === 'place' && item.slug) {
			const previous = places.get(item.slug);
			if (!previous || (item.description?.length ?? 0) > (previous.description?.length ?? 0)) {
				places.set(item.slug, item);
			}
		}
	} catch {}
}

// ISO 3166-1 alpha-2 names from Intl, plus the names OSM and directories use.
const ISO =
	'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(
		' '
	);
const ALIAS = {
	'United States of America': 'US',
	USA: 'US',
	UAE: 'AE',
	Russia: 'RU',
	Turkey: 'TR',
	Türkiye: 'TR',
	'Czech Republic': 'CZ',
	Vietnam: 'VN',
	'South Korea': 'KR',
	'North Korea': 'KP',
	'Ivory Coast': 'CI',
	'Democratic Republic of the Congo': 'CD',
	Congo: 'CG',
	'Republic of the Congo': 'CG',
	Swaziland: 'SZ',
	Eswatini: 'SZ',
	Macedonia: 'MK',
	Myanmar: 'MM',
	Burma: 'MM',
	'East Timor': 'TL',
	'Timor-Leste': 'TL',
	Palestine: 'PS',
	Brunei: 'BN',
	Laos: 'LA',
	Syria: 'SY',
	Iran: 'IR',
	Taiwan: 'TW',
	'Cape Verde': 'CV',
	'Hong Kong': 'HK',
	Macau: 'MO',
	Macao: 'MO',
	Kosovo: 'XK',
	'Holy See': 'VA',
	'Vatican City': 'VA',
	Micronesia: 'FM',
	Curaçao: 'CW',
	'United Kingdom': 'GB'
};
const display = new Intl.DisplayNames(['en'], { type: 'region' });
const nameToCode = new Map();
for (const code of ISO) {
	const name = display.of(code);
	if (name && name !== code) nameToCode.set(name, code);
}
for (const [name, code] of Object.entries(ALIAS)) nameToCode.set(name, code);

const statusOf = (status) => {
	const text = (status ?? '').toLowerCase().trim();
	if (!text) return 'operating';
	if (/decommission|closed|demolish|retire|cancel|withdraw|abandon/.test(text)) return null;
	if (/operational|operating|^open$|active|in service/.test(text)) return 'operating';
	if (/under construction|construction|building|in construction/.test(text)) return 'construction';
	if (/development|planned|proposed|announced|planning|future|concept/.test(text)) return 'planned';
	return null;
};
const clean = (value) =>
	typeof value === 'string'
		? value
				.normalize('NFC')
				.replace(/[\p{Cc}\s]+/gu, ' ')
				.trim()
		: '';
const SECURITY =
	/\b(biometric\w*|cctv|cameras?|video surveillance|surveillance|guards?|security personnel|mantraps?|man-traps?|access control|transponders?|key ?cards?|card access|turnstiles?|intercom|bollards?|barriers?|fences?|bullet[- ]?(?:proof|resistant)|ballistic|sbir|scif|security zones?|layers? of security|multi-?layer security|physical security|security checks?)\b/i;
const scrubText = (text) =>
	clean(
		(text ?? '')
			.split(/(?<=[.!?])\s+/)
			.filter((part) => !SECURITY.test(part))
			.join(' ')
	);
const scrubBullets = (list) => list?.filter((item) => !SECURITY.test(item));

const cache = existsSync(GEOCODE) ? JSON.parse(readFileSync(GEOCODE, 'utf8')) : {};
let lastRequest = 0;
const geocode = async (query) => {
	if (!query) return null;
	if (query in cache) return cache[query];
	const wait = 1200 - (Date.now() - lastRequest);
	if (wait > 0) await sleep(wait);
	lastRequest = Date.now();
	try {
		const response = await fetch(
			`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=1&q=${encodeURIComponent(query)}`,
			{
				headers: { 'user-agent': UA, accept: 'application/json' },
				signal: AbortSignal.timeout(25000)
			}
		);
		const list = await response.json();
		const hit = Array.isArray(list) ? list[0] : null;
		const value = hit
			? {
					lat: Number(hit.lat),
					lon: Number(hit.lon),
					class: hit.class,
					type: hit.type,
					addresstype: hit.addresstype,
					osm_type: hit.osm_type,
					osm_id: hit.osm_id,
					house: hit.address?.house_number ?? null
				}
			: null;
		cache[query] = value;
		writeFileSync(GEOCODE, JSON.stringify(cache));
		return value;
	} catch {
		return null;
	}
};
const isAddress = (hit) =>
	hit &&
	(hit.house ||
		[
			'building',
			'house',
			'commercial',
			'industrial',
			'office',
			'retail',
			'warehouse',
			'amenity'
		].includes(hit.addresstype) ||
		['building', 'amenity', 'office', 'shop', 'tourism', 'historic', 'leisure'].includes(
			hit.class
		));

const entries = [];
const skipped = { geocode: 0, country: 0, status: 0, name: 0 };
const join = (...parts) => parts.filter(Boolean).join(', ');
for (const place of places.values()) {
	const name = clean(place.name);
	if (!name) {
		skipped.name++;
		continue;
	}
	const country = nameToCode.get(clean(place.countryName));
	if (!country) {
		skipped.country++;
		continue;
	}
	const status = statusOf(place.status);
	if (!status) {
		skipped.status++;
		continue;
	}
	const city = clean(place.locality) || undefined;
	const region = clean(place.regionName) || undefined;
	const rawAddress = clean(place.address) || undefined;
	const firstPart = rawAddress?.split(',')[0]?.trim().toLowerCase();
	const street =
		rawAddress &&
		firstPart &&
		![city, region, clean(place.countryName)]
			.filter(Boolean)
			.some((part) => part.toLowerCase() === firstPart)
			? rawAddress
			: undefined;
	let position = null;
	let precision = null;
	if (street && city) {
		const hit = await geocode(join(street, city, region, place.countryName));
		if (isAddress(hit)) {
			position = [Number(hit.lon.toFixed(6)), Number(hit.lat.toFixed(6))];
			precision = 'address';
		}
	}
	if (!position && city) {
		const hit =
			(await geocode(join(city, region, place.countryName))) ??
			(await geocode(join(city, place.countryName)));
		if (hit) {
			position = [Number(hit.lon.toFixed(6)), Number(hit.lat.toFixed(6))];
			precision = 'city';
		}
	}
	if (!position || !precision) {
		skipped.geocode++;
		continue;
	}
	const hit =
		precision === 'address'
			? cache[join(street, city, region, place.countryName)]
			: (cache[join(city, region, place.countryName)] ?? cache[join(city, place.countryName)]);
	const positionSource = ['node', 'way', 'relation'].includes(hit?.osm_type)
		? `https://www.openstreetmap.org/${hit.osm_type}/${hit.osm_id}`
		: undefined;
	const website = (place.buttons ?? []).find(
		(button) =>
			/^https?:\/\//.test(button.href) &&
			!/datacentreinfo\.com/.test(button.href) &&
			/facility page|operator site|website/i.test(button.text)
	)?.href;
	const datasheet = (place.buttons ?? []).find(
		(button) => /^https?:\/\//.test(button.href) && /datasheet/i.test(button.text)
	)?.href;
	const powerText = place.props?.['Design power'];
	const power =
		powerText && /^[\d.]+\s*MW/i.test(powerText)
			? Number(powerText.match(/^[\d.]+/)?.[0])
			: undefined;
	const panel = (key) => {
		const list = scrubBullets(place.panels?.[key]);
		return list?.length ? list : undefined;
	};
	const description = scrubText(place.description) || clean(place.short) || undefined;
	entries.push({
		key: place.slug,
		url: place.url,
		name,
		...(clean(place.operator) && { operator: clean(place.operator) }),
		...(street && { address: join(street, city, region, place.countryName) }),
		...(city && { city }),
		country,
		position,
		precision,
		...(positionSource && { positionSource }),
		status,
		...(website && { website }),
		...(description && { description }),
		...(/^(19|20)\d{2}$/.test(clean(place.opened)) && { yearBuilt: Number(place.opened) }),
		...(power && power > 0 && { capacityMw: power }),
		...(clean(place.tier) && { tier: clean(place.tier) }),
		...(clean(place.props?.['Technical space']) && {
			technicalSpace: clean(place.props['Technical space'])
		}),
		...(panel('certs') && { certifications: panel('certs') }),
		...(panel('conn') && { connectivity: panel('conn') }),
		...(panel('tech') && { technical: panel('tech') }),
		...(panel('sust') && { sustainability: panel('sust') }),
		...(panel('conv') && { conveniences: panel('conv') }),
		...(datasheet && { datasheet })
	});
}
entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
const accessed = new Date().toISOString().slice(0, 10);
writeFileSync(
	'data/directories/datacentreinfo.json',
	`${JSON.stringify({ source: 'https://datacentreinfo.com/datacentres/', accessed, entries })}\n`
);
console.log('places', places.size, 'entries', entries.length, 'skipped', skipped);
