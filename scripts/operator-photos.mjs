import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Finds facility photographs on official operator pages already fetched by operator-pages.mjs.
// Only a page whose website URL belongs to one active site is used, and an image must name
// that site (name, city or site code) and look like facility photography, not a logo or banner.
const ROOT = 'pipeline/.cache/operator-pages';
const DETAILS = 'static/data/details';
const OUT = 'data/operator-details.json';
const LIMIT = Number(process.argv.find((arg) => arg.startsWith('--limit='))?.split('=')[1] ?? 300);

const GENERIC = new Set(
	`data center centers centre centres datacenter datacenters datacentre datacentres dc facility site the and of building campus colocation colo cloud services service technology technologies group company limited ltd inc llc gmbh`.split(
		' '
	)
);
const BAD =
	/(logo|icon|favicon|badge|award|certif|partner|sponsor|client|flag|social|avatar|headshot|portrait|team|people|person|sprite|placeholder|pixel|tracking|loader|spinner|banner|hero|cover|background|bg[-_.]|footer|header|breadcrumb|arrow|button|play|video|map|skyline|cityscape|downtown|template-related|search|share|linkedin|facebook|twitter|youtube|instagram|guide-to|cybersecurity|featured|disclos|esg|ebook|whitepaper|webinar|event|news|blog|comparison|table|factsheet|mockup|layout|floorplan|floor-plan|diagram|login|wechat|mail|\$\{)/i;
const STRONG =
	/(data.?cent(?:er|re)|datacenter|data.?centres?|server.?room|server.?rack|cold.?aisle|interior|exterior|campus|facility|dc[-_ ]?\d|rack|mmr|generator|cooling|fire.?suppression|building|aerial|datacentre)/i;
const words = (text) => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
const codes = (text) =>
	new Set(
		(text.toLowerCase().match(/\b[a-z]{2,6}[- ]?\d{1,3}\b/g) ?? []).map((code) =>
			code.replace(/[^a-z0-9]/g, '')
		)
	);

function siteTokens(facility) {
	const name = facility.name?.[0]?.value ?? '';
	const city = facility.city?.[0]?.value ?? '';
	const operator = new Set(words(facility.operator?.[0]?.value ?? ''));
	const tokens = new Set();
	for (const word of words(`${name} ${city}`)) {
		if (word.length >= 3 && !GENERIC.has(word) && !operator.has(word)) tokens.add(word);
	}
	return tokens;
}

const byWebsite = new Map();
for (const file of readdirSync(DETAILS)) {
	if (!file.endsWith('.json')) continue;
	for (const facility of JSON.parse(readFileSync(join(DETAILS, file), 'utf8'))) {
		if (facility.removed) continue;
		for (const claim of facility.website ?? []) {
			const entry = byWebsite.get(claim.value) ?? { facilities: [] };
			entry.facilities.push(facility);
			byWebsite.set(claim.value, entry);
		}
	}
}

const candidates = [];
for (const file of readdirSync(ROOT).sort()) {
	if (!file.endsWith('.json')) continue;
	const meta = JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
	if (!meta.ok) continue;
	const url = meta.url;
	const info = byWebsite.get(url);
	if (!info || info.facilities.length !== 1) continue;
	const facility = info.facilities[0];
	if ((facility.photos ?? []).length > 0) continue;
	const own = siteTokens(facility);
	if (own.size === 0) continue;
	const siteCodes = codes(facility.name?.[0]?.value ?? '');
	const htmlFile = join(ROOT, `${file.slice(0, -5)}.html`);
	if (!existsSync(htmlFile)) continue;
	const html = readFileSync(htmlFile, 'utf8');
	const images = [];
	const seen = new Set();
	for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
		const tag = match[0];
		const src = /\b(?:src|data-src|data-original-src)\s*=\s*["']([^"']+)["']/i.exec(tag);
		if (!src) continue;
		const raw = src[1]
			.replaceAll('&amp;', '&')
			.replaceAll('&#38;', '&')
			.replaceAll('&quot;', '"')
			.trim();
		if (!raw || raw.startsWith('data:')) continue;
		let resolved;
		try {
			resolved = new URL(raw, meta.finalUrl ?? url);
		} catch {
			continue;
		}
		if (!/^https?:$/.test(resolved.protocol)) continue;
		if (/\.(svg|ico|gif)(\?|$)/i.test(resolved.pathname)) continue;
		const altMatch = /\balt\s*=\s*["']([^"']*)["']/i.exec(tag);
		const alt = altMatch ? altMatch[1].replaceAll('&amp;', '&') : '';
		const width = Number(/\bwidth\s*=\s*["']?(\d+)/i.exec(tag)?.[1] ?? 0);
		const height = Number(/\bheight\s*=\s*["']?(\d+)/i.exec(tag)?.[1] ?? 0);
		const text = `${resolved.href} ${alt}`;
		if (BAD.test(text)) continue;
		if (width && width < 280) continue;
		if (height && height < 160) continue;
		if (!STRONG.test(text)) continue;
		const base = resolved.pathname.split('/').pop() ?? '';
		const found = new Set(words(`${base} ${alt}`));
		if (![...own].some((token) => found.has(token))) continue;
		const imageCodes = codes(`${base} ${alt}`);
		if (siteCodes.size > 0 && imageCodes.size > 0) {
			const shared = [...siteCodes].some((code) => imageCodes.has(code));
			if (!shared) continue;
		}
		if (seen.has(resolved.href)) continue;
		seen.add(resolved.href);
		images.push(resolved.href);
		if (images.length >= 2) break;
	}
	if (images.length === 0) continue;
	if (/\/(?:news|blog|press|articles?)(?:\/|$)/i.test(new URL(url).pathname)) continue;
	candidates.push({
		website: url,
		source: meta.finalUrl ?? url,
		accessed: meta.fetched,
		photos: images
	});
}

const details = JSON.parse(readFileSync(OUT, 'utf8'));
let added = 0;
for (const candidate of candidates) {
	if (added >= LIMIT) break;
	const entry = details.find(
		(item) => item.website === candidate.website && item.source === candidate.source
	);
	if (entry) {
		const current = new Set(entry.photos ?? []);
		const extra = candidate.photos.filter((photo) => !current.has(photo));
		if (extra.length === 0) continue;
		entry.photos = [...(entry.photos ?? []), ...extra];
	} else {
		details.push(candidate);
	}
	added += candidate.photos.length;
}
details.sort((a, b) => a.website.localeCompare(b.website) || a.source.localeCompare(b.source));
writeFileSync(OUT, `${JSON.stringify(details, null, 1)}\n`);
console.log(`${added} operator photos prepared from ${candidates.length} page candidates`);
