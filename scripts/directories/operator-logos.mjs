// Finds an operator's official logo on its own website for operators that the directory
// catalogues do not cover. Reads only the website claim already on the operator's sites; no
// search engine, no directory and no bypass. Each accepted mark is saved with the page it came
// from so `logo-masks.mjs` can make the mono and colour variants.
//
// Run: node scripts/directories/operator-logos.mjs [--workers=12] [--limit=N] [--force]
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';

const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ROOT = 'pipeline/.cache/operator-logos';
const HTML = join(ROOT, 'html');
const ENTRIES = join(ROOT, 'entries');
const SOURCE = 'pipeline/.cache/directories/logos-source';
const OUT = 'data/logos-official.json';
const TODAY = new Date().toISOString().slice(0, 10);
const SKIP_HOSTS = new Set(
	`facebook.com linkedin.com twitter.com x.com instagram.com youtube.com google.com googleusercontent.com
	apple.com wikipedia.org wikidata.org wikimedia.org peeringdb.com datacentermap.com baxtel.com datacenters.com
	datacentreinfo.com cloudflare.com cloudflare.net amazonaws.com cloudfront.net github.com gitlab.com
	wordpress.com wixsite.com squarespace.com weebly.com webflow.io godaddy.com shopify.com medium.com
	blogspot.com tumblr.com reddit.com whatsapp.com wa.me telegram.me t.me tiktok.com vimeo.com issuu.com
	scribd.com yumpu.com calameo.com maps.app.goo.gl goo.gl bit.ly tinyurl.com archive.org web.archive.org`
		.split(/\s+/)
		.filter(Boolean)
);
const SKIP_TLDS = new Set(['google', 'maps', 'app.goo.gl']);
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => {
	const hit = args.find((arg) => arg.startsWith(name + '='));
	return hit ? hit.slice(name.length + 1) : fallback;
};
const workers = Number(option('--workers', 12));
const limit = Number(option('--limit', 0));
const force = flag('--force');
const ONLY = option('--only', '');
const rejected = new Set(
	existsSync('data/logos-rejected.json')
		? JSON.parse(readFileSync('data/logos-rejected.json', 'utf8')).entries.map((entry) => entry.key)
		: []
);
const REJECTED = new Set([
	'Alexander Galchenko',
	'Budapesti Ingatlan Hasznosítási és Fejlesztési Nyrt.',
	'4WNET ES TELECOMUNICAÇÕES LTDA',
	'Atlantech Online, Inc.',
	'Cellnex Netherlands B.V.',
	'Convergenze S.p.A.SB',
	'Exoscale',
	'G8',
	'innovIT360 AG',
	'IsoFusion / Colocation Northwest',
	'L&T Network Services Private Limited',
	'Lightboard ⭑ Built On Light',
	'Ncell',
	'Netinternet Bilisim Teknolojileri AS',
	'Oosha Ltd',
	'Proximus NV',
	'TransAfrica Communications Ltd',
	'VAS "Latvijas Valsts radio un televizijas centrs"'
]);

mkdirSync(HTML, { recursive: true });
mkdirSync(ENTRIES, { recursive: true });
mkdirSync(SOURCE, { recursive: true });

const slugify = (name) =>
	name
		.normalize('NFKD')
		.replace(/\p{M}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60) || 'operator';

function loadTargets() {
	const index = JSON.parse(readFileSync('static/data/index.json', 'utf8'));
	const logos = JSON.parse(readFileSync('static/data/logos.json', 'utf8'));
	const missing = new Set(
		index.operators.filter(
			(operator) => !logos[operator] || logos[operator].path.includes('-official.webp')
		)
	);
	if (ONLY) {
		for (const name of ONLY.split(/\n/)) if (name.trim()) missing.add(name.trim());
	}
	const websites = new Map();
	const records = new Map();
	for (const file of readdirSync('static/data/details')) {
		if (!file.endsWith('.json')) continue;
		const list = JSON.parse(readFileSync(join('static/data/details', file), 'utf8'));
		for (const record of list) {
			if (record.removed) continue;
			const operator = record.operator?.[0]?.value;
			if (!operator || !missing.has(operator) || REJECTED.has(operator)) continue;
			if (rejected.has(`${slugify(operator)}-official`)) continue;
			records.set(operator, (records.get(operator) ?? 0) + 1);
			const claims = Array.isArray(record.website) ? record.website : [];
			for (const claim of claims) {
				try {
					const host = new URL(claim.value).hostname.replace(/^www\./i, '').toLowerCase();
					if (!host.includes('.')) continue;
					const map = websites.get(operator) ?? new Map();
					map.set(host, (map.get(host) ?? 0) + 1);
					websites.set(operator, map);
				} catch {
					// Not a usable website claim.
				}
			}
		}
	}
	const hostOwners = new Map();
	for (const [operator, hosts] of websites) {
		for (const host of hosts.keys()) {
			const owners = hostOwners.get(host) ?? new Set();
			owners.add(operator);
			hostOwners.set(host, owners);
		}
	}
	const targets = [];
	for (const [operator, hosts] of websites) {
		const ranked = [...hosts]
			.filter(([host]) => {
				if (SKIP_HOSTS.has(host)) return false;
				const suffix = host.split('.').pop() ?? '';
				if (SKIP_TLDS.has(suffix)) return false;
				if (hostOwners.get(host)?.size > 1) return false;
				return true;
			})
			.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
		if (ranked.length === 0) continue;
		const host = ranked[0][0];
		targets.push({
			operator,
			host,
			sites: records.get(operator) ?? 0,
			key: `${slugify(operator)}-official`
		});
	}
	return targets.sort((a, b) => b.sites - a.sites || a.operator.localeCompare(b.operator));
}

const sha1 = (text) => createHash('sha1').update(text).digest('hex');

function parseAttributes(markup) {
	const attrs = {};
	for (const match of markup.matchAll(
		/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g
	)) {
		attrs[match[1].toLowerCase()] = (match[2] ?? match[3] ?? match[4] ?? '').trim();
	}
	return attrs;
}

const decode = (value) =>
	value
		.replaceAll('&amp;', '&')
		.replaceAll('&#38;', '&')
		.replaceAll('&#x26;', '&')
		.replaceAll('&quot;', '"');

function resolveUrl(base, value) {
	if (!value || /^data:/i.test(value)) return null;
	try {
		const url = new URL(decode(value), base);
		if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
		url.hash = '';
		return url.href;
	} catch {
		return null;
	}
}

function candidates(html, pageUrl, operator, host) {
	const found = new Map();
	const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
	const own = plain(operator)
		.split(/[^a-z0-9]+/)
		.filter((word) => word.length >= 4);
	const hostLabel = plain(host.split('.')[0]).replace(/[^a-z0-9]+/g, '');
	const brand = [...new Set([...own, hostLabel])].filter((word) => word.length >= 3);
	const vendor =
		/(samsung|vmware|europcar|google|microsoft|amazon|facebook|linkedin|twitter|instagram|youtube|partner|sponsor|advert|banner|hero|slide|slider|carousel|photo|gallery|rack|traffic|chart|graph|octet|promo|event|news|blog|webinar|ebook|whitepaper|customer|case-study)/g;
	const add = (url, score, kind, trusted = true) => {
		if (!url) return;
		const previous = found.get(url);
		if (!previous || previous.score < score) found.set(url, { url, score, kind, trusted });
	};
	for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
		const attrs = parseAttributes(match[0]);
		const rel = (attrs.rel ?? '').toLowerCase();
		if (!rel.includes('icon')) continue;
		const url = resolveUrl(pageUrl, attrs.href);
		if (!url) continue;
		if (/\.svg(?:$|\?)/.test(url)) continue;
		let score = rel.includes('apple-touch-icon') ? 55 : 18;
		const sizes = attrs.sizes ?? '';
		if (/\d+x\d+/.test(sizes)) {
			const largest = Math.max(...sizes.matchAll(/(\d+)x\d+/g).map((m) => Number(m[1])));
			score += Math.min(20, largest / 10);
		}
		add(url, score, rel);
	}
	for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
		const attrs = parseAttributes(match[0]);
		const raw =
			attrs.src ||
			attrs['data-src'] ||
			attrs['data-lazy-src'] ||
			(attrs.srcset ?? '').split(',')[0]?.trim().split(/\s+/)[0];
		const url = resolveUrl(pageUrl, raw);
		if (!url) continue;
		const text = plain([url, attrs.alt ?? '', attrs.class ?? '', attrs.id ?? ''].join(' '));
		if (/\.svg(?:$|\?)/.test(url)) continue;
		if (
			/(?:^|[/_.-])(sprite|avatar|pixel|spacer|loader|placeholder|icon)/.test(text) &&
			!/logo/.test(text)
		)
			continue;
		const brandMatch = brand.some((word) => text.includes(word));
		const forVendor = [...text.matchAll(vendor)].some(
			([word]) => !brand.some((ownWord) => ownWord.includes(word) || word.includes(ownWord))
		);
		if (forVendor) continue;
		const before = html.slice(Math.max(0, match.index - 3000), match.index).toLowerCase();
		const inHeader = before.lastIndexOf('<header') > before.lastIndexOf('</header>');
		const inNav = before.lastIndexOf('<nav') > before.lastIndexOf('</nav>');
		if (!inHeader && !inNav && !brandMatch) continue;
		let score = 0;
		if (
			/(iphone|samsung|galaxy|xiaomi|redmi|product|reklam|stratejik|cozum|locations?[-_]|iso[-_]?(?:270|9001)|27017|ispa-logo|badge|award|certif|seal|city_v1|sunset-header|construction|mega-menu)/.test(
				text
			)
		)
			continue;
		if (/\b(logo|brand|wordmark|site-logo|header-logo)\b/.test(text)) score += 55;
		if (text.includes('logo')) score += 15;
		if (brandMatch) score += 25;
		if (inHeader) score += 25;
		if (inNav) score += 12;
		if (Number(attrs.width) && Number(attrs.width) <= 40) score -= 25;
		if (Number(attrs.height) && Number(attrs.height) <= 20) score -= 25;
		add(url, score, 'img', inHeader || inNav || brandMatch);
	}
	for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
		const attrs = parseAttributes(match[0]);
		const key = (attrs.property ?? attrs.name ?? '').toLowerCase();
		if (key !== 'og:logo' && key !== 'og:image') continue;
		const url = resolveUrl(pageUrl, attrs.content);
		if (!url) continue;
		if (/\.svg(?:$|\?)/.test(url)) continue;
		const text = plain(url);
		if (key === 'og:logo') add(url, 65, 'og:logo');
		else if (/logo|brand/.test(text) && brand.some((word) => text.includes(word)))
			add(url, 40, 'og:image');
	}
	return [...found.values()].sort((a, b) => b.score - a.score);
}

function imageSize(bytes, mime) {
	try {
		if (mime === 'image/png' && bytes.length >= 24)
			return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
		if (mime === 'image/gif' && bytes.length >= 10)
			return { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) };
		if (mime === 'image/jpeg') {
			let offset = 2;
			while (offset + 9 < bytes.length) {
				if (bytes[offset] !== 0xff) {
					offset++;
					continue;
				}
				const marker = bytes[offset + 1];
				if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
					return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
				const length = bytes.readUInt16BE(offset + 2);
				if (length < 2) break;
				offset += 2 + length;
			}
		}
		if (
			mime === 'image/webp' &&
			bytes.length >= 30 &&
			bytes.subarray(0, 4).equals(Buffer.from('RIFF'))
		) {
			const kind = bytes.subarray(12, 16).toString('ascii');
			if (kind === 'VP8X' && bytes.length >= 30)
				return {
					width: 1 + bytes.readUIntLE(24, 3),
					height: 1 + bytes.readUIntLE(27, 3)
				};
			if (kind === 'VP8 ' && bytes.length >= 30)
				return {
					width: bytes.readUInt16LE(26) & 0x3fff,
					height: bytes.readUInt16LE(28) & 0x3fff
				};
			if (kind === 'VP8L' && bytes.length >= 25) {
				const bits = bytes.readUInt32LE(21);
				return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
			}
		}
	} catch {
		// Unknown dimensions; accepted only if the image is large enough.
	}
	return null;
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' };

async function fetchText(url) {
	const response = await fetch(url, {
		headers: {
			'user-agent': UA,
			accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
			'accept-language': 'en-US,en;q=0.9'
		},
		redirect: 'follow',
		signal: AbortSignal.timeout(20_000)
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const type = (response.headers.get('content-type') ?? '').toLowerCase();
	const text = (await response.text()).slice(0, 2_000_000);
	if (!type.includes('html') && !text.includes('<html') && !text.includes('<HTML'))
		throw new Error('not HTML');
	return { html: text, url: response.url || url };
}

async function fetchImage(url) {
	const response = await fetch(url, {
		headers: {
			'user-agent': UA,
			accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*'
		},
		redirect: 'follow',
		signal: AbortSignal.timeout(20_000)
	});
	if (!response.ok) throw new Error(`HTTP ${response.status}`);
	const mime = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
	if (!EXT[mime]) throw new Error(`not a raster image (${mime || 'unknown'})`);
	const bytes = Buffer.from(await response.arrayBuffer());
	if (bytes.length < 400 || bytes.length > 3_000_000) throw new Error('image size');
	const size = imageSize(bytes, mime);
	if (!size || size.width < 64 || size.height < 20 || size.width < 64)
		throw new Error('image too small');
	if (Math.max(size.width, size.height) / Math.min(size.width, size.height) > 14)
		throw new Error('image too wide');
	return { bytes, mime, size, url: response.url || url };
}

async function processTarget(target) {
	const entryFile = join(ENTRIES, `${target.key}.json`);
	if (!force && existsSync(entryFile)) {
		const saved = JSON.parse(readFileSync(entryFile, 'utf8'));
		return saved.ok ? saved : null;
	}
	const htmlHash = sha1(target.host);
	const htmlFile = join(HTML, `${htmlHash}.html`);
	let html = '';
	let pageUrl = `https://${target.host}/`;
	try {
		if (!force && existsSync(htmlFile)) {
			html = readFileSync(htmlFile, 'utf8');
		} else {
			const result = await fetchText(pageUrl);
			html = result.html;
			pageUrl = result.url;
			writeFileSync(htmlFile, html);
			writeFileSync(join(HTML, `${htmlHash}.url`), pageUrl);
		}
		const savedUrl = join(HTML, `${htmlHash}.url`);
		if (existsSync(savedUrl)) pageUrl = readFileSync(savedUrl, 'utf8').trim() || pageUrl;
	} catch {
		writeFileSync(
			entryFile,
			JSON.stringify({ ok: false, operator: target.operator, host: target.host })
		);
		return null;
	}
	const list = candidates(html, pageUrl, target.operator, target.host).slice(0, 8);
	for (const candidate of list) {
		try {
			if (candidate.kind === 'img' && !candidate.trusted) continue;
			const image = await fetchImage(candidate.url);
			const ext = EXT[image.mime];
			const sourceFile = join(SOURCE, `${target.key}.${ext}`);
			renameSyncOrWrite(sourceFile, image.bytes);
			const entry = {
				ok: true,
				entry: {
					key: target.key,
					name: target.operator,
					page: pageUrl,
					logo: candidate.url,
					path: `/logos/operators/${target.key}.webp`,
					color: `/logos/color/${target.key}.webp`
				},
				width: image.size.width,
				height: image.size.height,
				kind: candidate.kind
			};
			writeFileSync(entryFile, JSON.stringify(entry, null, 1));
			return entry;
		} catch {
			// Try the next candidate on the same page.
		}
	}
	writeFileSync(
		entryFile,
		JSON.stringify({ ok: false, operator: target.operator, host: target.host })
	);
	return null;
}

function renameSyncOrWrite(file, bytes) {
	const temporary = `${file}.tmp`;
	writeFileSync(temporary, bytes);
	renameSync(temporary, file);
}

const targets = loadTargets();
const pending = limit > 0 ? targets.slice(0, limit) : targets;
console.log(`${pending.length} operators without a logo have an official website`);
let next = 0;
let done = 0;
let found = 0;
const successes = [];
await Promise.all(
	Array.from({ length: workers }, async () => {
		for (;;) {
			const target = pending[next++];
			if (!target) return;
			const result = await processTarget(target);
			done++;
			if (result?.ok) {
				successes.push(result.entry);
				found++;
			}
			if (done % 50 === 0) console.log(`${done}/${pending.length}: ${found} logos`);
		}
	})
);
// Turn the cached successes into the catalog so a rerun keeps earlier work.
const all = new Map();
for (const file of readdirSync(ENTRIES)) {
	if (!file.endsWith('.json')) continue;
	try {
		const saved = JSON.parse(readFileSync(join(ENTRIES, file), 'utf8'));
		if (
			saved.ok &&
			saved.entry &&
			!REJECTED.has(saved.entry.name) &&
			!rejected.has(saved.entry.key)
		)
			all.set(saved.entry.key, saved.entry);
	} catch {
		// Ignore a partial cache file.
	}
}
const entries = [...all.values()].sort((a, b) => a.key.localeCompare(b.key));
const catalog = {
	source: 'https://github.com/hiiruki/dclassified',
	accessed: TODAY,
	entries
};
writeFileSync(OUT, `${JSON.stringify(catalog, null, 1)}\n`);
console.log(`${entries.length} official operator logos written to ${OUT} (${found} new this run)`);
