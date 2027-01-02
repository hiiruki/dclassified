// Finds missing marks from a reviewed image link, an organisation upload, the operator's website
// or its Data Center Map company page. A page behind a challenge is skipped. The
// mark is captured from the rendered page on a transparent ground, so SVG, inline SVG, CSS
// backgrounds and bitmaps all take the same path. `logo-masks.mjs` then makes the mono and colour
// variants.
//
// Results are cached per operator. `weak` marks a page whose name does not confirm the operator:
// look at those before publishing, and list a wrong image in data/logos-rejected.json.
//
// Run: node scripts/directories/operator-logos.mjs [--workers=10] [--limit=N] [--only="A|B"]
// `--only` reads operators again that already have a logo, to replace a poor one.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { nameWithoutLegalForm } from '../../pipeline/identity.ts';

const ROOT = 'pipeline/.cache/operator-logos';
const ENTRIES = join(ROOT, 'entries');
const WEBSITES = join(ROOT, 'websites.json');
const ORGS = 'pipeline/.cache/directories/peeringdb-orgs.json';
const DCM = 'pipeline/.cache/directories/datacentermap-details.jsonl';
const SOURCE = 'pipeline/.cache/directories/logos-source';
const OUT = 'data/logos-official.json';
const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
/** Hosts that carry pages of many companies, so their own mark is never the operator's. */
const SKIP_HOSTS =
	/(^|\.)(facebook|linkedin|twitter|x|instagram|youtube|google|goo|apple|wikipedia|wikidata|wikimedia|peeringdb|datacentermap|baxtel|datacenters|datacentreinfo|cloudflare|amazonaws|github|gitlab|wordpress|wixsite|blogspot|medium|example|bit|tinyurl|archive)\.[a-z.]+$/;
const GENERIC = new Set(
	'data center centre centers centres datacenter datacenters telecom telecommunications telecomunicacoes internet network networks group services service solutions systems technology technologies cloud hosting digital online communications company global international limited the and'.split(
		' '
	)
);

const option = (name, fallback) =>
	process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const workers = Number(option('workers', 10));
const limit = Number(option('limit', 0)) || Infinity;
const only = option('only', '').split('|').filter(Boolean);

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
for (const dir of [ENTRIES, SOURCE]) mkdirSync(dir, { recursive: true });

const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const norm = (name) =>
	plain(nameWithoutLegalForm(name))
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim();
function slugify(name) {
	const slug = plain(name)
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60);
	// A name in another script leaves little or nothing; the hash keeps such operators apart.
	const lost = plain(name).replace(/[\p{ASCII}]/gu, '').length > 0;
	const hash = createHash('sha1').update(name).digest('hex').slice(0, 8);
	return slug && !lost ? slug : `${slug || 'operator'}-${hash}`;
}
const hostOf = (url) => {
	try {
		return new URL(url).hostname.replace(/^www\./, '').toLowerCase();
	} catch {
		return '';
	}
};

/** Words that name the operator, and its initials, as they could appear in a host or a title. */
function brandWords(operator) {
	const parts = norm(operator).split(' ').filter(Boolean);
	const own = parts.filter((word) => word.length >= 3 && !GENERIC.has(word));
	const extra = [parts.join('')];
	if (parts.length >= 3) extra.push(parts.map((word) => word[0]).join(''));
	return [...new Set([...own, ...extra])].filter((word) => word.length >= 3);
}

const rejected = new Set(readJson('data/logos-rejected.json').entries.map((entry) => entry.key));

async function loadOrganisations() {
	if (!existsSync(ORGS)) {
		const response = await fetch('https://www.peeringdb.com/api/org?limit=0', {
			headers: { 'user-agent': UA }
		});
		if (!response.ok) throw new Error(`PeeringDB answered ${response.status}`);
		const { data } = await response.json();
		writeFileSync(
			ORGS,
			JSON.stringify(
				data.map(({ id, name, aka, name_long, website, logo, country }) => ({
					id,
					names: [name, aka, name_long].filter(Boolean),
					website,
					logo,
					country
				}))
			)
		);
	}
	const byName = new Map();
	for (const org of readJson(ORGS))
		for (const name of org.names) {
			const key = norm(name);
			if (key) byName.set(key, [...(byName.get(key) ?? []), org]);
		}
	return byName;
}

/** Company pages with a logo, by company name, from the cached Data Center Map profiles. */
function loadCompanies() {
	const companies = new Map();
	if (!existsSync(DCM)) return companies;
	for (const line of readFileSync(DCM, 'utf8').split('\n')) {
		if (!line) continue;
		const { name, link, logo } = JSON.parse(line).props?.dc?.companies ?? {};
		if (name && link && logo) companies.set(name.toLowerCase(), { link, logo });
	}
	return companies;
}

async function loadTargets() {
	const index = readJson('static/data/index.json');
	const logos = readJson('static/data/logos.json');
	const operatorOf = new Map(index.sites.map((site) => [site[0], index.operators[site[2]]]));
	const targets = new Map();
	for (const file of readdirSync('static/data/details')) {
		for (const record of readJson(join('static/data/details', file))) {
			const operator = operatorOf.get(record.id);
			if (!operator || (only.length > 0 ? !only.includes(operator) : logos[operator])) continue;
			const target = targets.get(operator) ?? {
				operator,
				sites: 0,
				countries: new Set(),
				names: new Set([operator]),
				websites: new Map()
			};
			target.sites++;
			target.countries.add(record.country);
			// The other claims can name an earlier owner, whose mark is not this operator's.
			if (record.operator?.[0]) target.names.add(record.operator[0].value);
			for (const { value } of record.website ?? []) {
				const host = hostOf(value);
				if (host) target.websites.set(host, (target.websites.get(host) ?? 0) + 1);
			}
			targets.set(operator, target);
		}
	}
	// Found by operator-logos-wikidata.mjs for an exact name match, or looked up by hand: a website, or
	// `{website, logo, page}` with the image itself where the site is closed or does not show it.
	const extra = existsSync(WEBSITES) ? readJson(WEBSITES) : {};
	const organisations = await loadOrganisations();
	const companies = loadCompanies();
	return [...targets.values()]
		.map((target) => {
			const hosts = [...target.websites].sort((a, b) => b[1] - a[1]).map(([host]) => host);
			const known = extra[target.operator];
			const website = typeof known === 'string' ? known : known?.website;
			if (website) hosts.unshift(hostOf(website));
			const org = [...target.names]
				.flatMap((name) => organisations.get(norm(name)) ?? [])
				.find((o) => target.countries.has(o.country) || hosts.includes(hostOf(o.website)));
			if (org?.website) hosts.push(hostOf(org.website));
			return {
				operator: target.operator,
				sites: target.sites,
				slug: slugify(target.operator),
				brand: brandWords(target.operator),
				hosts: [...new Set(hosts)].filter((host) => host && !SKIP_HOSTS.test(host)).slice(0, 3),
				org: org?.logo ? org : null,
				link: known?.logo && (known.page || website) ? known : null,
				company: [...target.names].map((name) => companies.get(name.toLowerCase())).find(Boolean)
			};
		})
		.filter((target) => target.hosts.length > 0 || target.org || target.link || target.company)
		.sort((a, b) => b.sites - a.sites || a.operator.localeCompare(b.operator))
		.slice(0, limit);
}

/** Runs in the page. Marks the element most likely to be the logo and describes it. */
function pickLogo(brand) {
	const text = (...parts) =>
		parts
			.filter((part) => typeof part === 'string')
			.join(' ')
			.normalize('NFKD')
			.replace(/\p{M}/gu, '')
			.toLowerCase();
	const attributes = (element) =>
		text(
			element.getAttribute('class'),
			element.id,
			element.getAttribute('alt'),
			element.getAttribute('title'),
			element.getAttribute('aria-label')
		);
	const named = (value) =>
		brand.some((word) => value.replace(/[^\p{L}\p{N}]+/gu, '').includes(word));
	const other =
		/flag|lang|search|menu|cart|phone|whats|facebook|twitter|linkedin|instagram|youtube|partner|client|customer|sponsor|certif|iso[-_ ]?\d|badge|award|arrow|chevron|close|burger|cookie|consent|chat|avatar|banner|slide|hero|play|user|login|sprite/;
	const isHome = (href) => {
		try {
			const url = new URL(href, location.href);
			return (
				url.hostname.replace(/^www\./, '') === location.hostname.replace(/^www\./, '') &&
				/^\/?([a-z]{2}([-_][a-z]{2})?\/?)?(index\.\w+|home\/?)?$/i.test(url.pathname)
			);
		} catch {
			return false;
		}
	};
	let best = null;
	for (const element of document.querySelectorAll('img, svg, a, div, span, h1, i')) {
		if (element.parentElement?.closest('svg')) continue;
		const box = element.getBoundingClientRect();
		if (box.width < 24 || box.height < 12 || box.width > 760 || box.height > 340) continue;
		if (box.top < 0 || box.left < 0 || box.top > 420 || box.right > innerWidth + 1) continue;
		const style = getComputedStyle(element);
		if (style.visibility === 'hidden' || Number(style.opacity) < 0.3) continue;
		const isImage = element.tagName === 'IMG';
		const isSvg = element.tagName.toLowerCase() === 'svg';
		let source = '';
		if (isImage) {
			if (!element.complete || element.naturalWidth === 0) continue;
			source = element.currentSrc || element.src;
		} else if (!isSvg) {
			source = /url\("?([^")]+)"?\)/.exec(style.backgroundImage)?.[1] ?? '';
			if (!source) continue;
		}
		const file = source.startsWith('data:')
			? ''
			: text(decodeURI(source.split('?')[0]).slice(-120));
		const own = `${attributes(element)} ${file}`;
		let around = '';
		let home = false;
		let header = false;
		for (let node = element, depth = 0; node && node !== document.body; node = node.parentElement) {
			if (depth > 0 && depth < 5) around += ` ${attributes(node)}`;
			if (depth < 6 && node.tagName === 'A' && isHome(node.href)) home = true;
			if (
				/^(HEADER|NAV)$/.test(node.tagName) ||
				node.getAttribute('role') === 'banner' ||
				/\b(site-)?(header|navbar|masthead|topbar)\b/i.test(node.getAttribute('class') ?? '')
			)
				header = true;
			depth++;
		}
		const hinted = /logo|brand|wordmark/.test(own);
		const ownName = named(own);
		let score = 0;
		if (hinted) score += 45;
		else if (/logo|brand/.test(around)) score += 35;
		if (home) score += 30;
		if (header) score += 15;
		if (ownName) score += 25;
		if (box.top < 170) score += 10;
		if (box.left < innerWidth / 2) score += 5;
		if (other.test(own) && !ownName) score -= 60;
		if (!isImage && !isSvg && !hinted) score -= 20;
		if (Math.max(box.width, box.height) < 40) score -= 20;
		if (score >= 50 && (!best || score > best.score))
			best = { element, score, source: source.startsWith('data:') ? '' : source };
	}
	if (!best) return null;
	best.element.setAttribute('data-logo', '');
	return { score: best.score, source: best.source };
}

/** A drawing that is only referenced with `<use>`, and a header that fades in, have to show too. */
const HIDE = `*, *::before, *::after { visibility: hidden !important; transition: none !important; animation: none !important; }
html, body { background: transparent !important; }
[data-logo], [data-logo] *, symbol, symbol *, defs * { visibility: visible !important; }
:has([data-logo]) { opacity: 1 !important; filter: none !important; }
[data-logo] { background-color: transparent !important; }`;

/** The marked element alone, on a transparent ground. */
async function capture(page) {
	await page.addStyleTag({ content: HIDE });
	const logo = page.locator('[data-logo]').first();
	await page.waitForTimeout(150);
	return logo.screenshot({ omitBackground: true, timeout: 8000 });
}

const BLOCKED =
	/just a moment|attention required|access denied|checkpoint|forbidden|not found|for sale|parked|parking|suspended|default (web )?page|welcome to nginx|iis windows|coming soon|domain/i;

async function fromWebsite(context, target) {
	for (const host of target.hosts) {
		for (const base of [`https://www.${host}/`, `https://${host}/`, `http://${host}/`]) {
			if (base.includes('//www.') && host.split('.').length > 3) continue;
			const page = await context.newPage();
			try {
				const response = await page.goto(base, { waitUntil: 'domcontentloaded', timeout: 20_000 });
				if (!response || response.status() >= 400) continue;
				await page.waitForLoadState('load', { timeout: 8000 }).catch(() => {});
				await page.waitForTimeout(1500);
				const title = await page.title();
				if (BLOCKED.test(title)) break;
				const site = plain(
					`${hostOf(page.url())} ${title} ${await page
						.locator('meta[property="og:site_name"]')
						.first()
						.getAttribute('content', { timeout: 500 })
						.catch(() => '')}`
				).replace(/[^\p{L}\p{N}]+/gu, '');
				const found = await page.evaluate(pickLogo, target.brand);
				if (!found) break;
				const bytes = await capture(page);
				return {
					suffix: 'official',
					bytes,
					page: page.url().split('#')[0],
					logo: /^https?:/.test(found.source) ? found.source : page.url().split('#')[0],
					weak: !target.brand.some((word) => site.includes(word)),
					title: title.slice(0, 120)
				};
			} catch {
				// Try the next address of the same website.
			} finally {
				await page.close().catch(() => {});
			}
		}
	}
	return null;
}

async function fromUpload(context, upload) {
	const page = await context.newPage();
	try {
		await page.setContent('<body style="margin:0"><img data-logo style="display:block"></body>');
		const loaded = await page.evaluate(async (url) => {
			const image = document.querySelector('img');
			image.src = url;
			await image.decode();
			// Shown at a third of 1024 px, because the page is captured at three times its size.
			const scale = 341 / Math.max(image.naturalWidth, image.naturalHeight);
			image.style.width = `${image.naturalWidth * scale}px`;
			// Vector artwork can have a small intrinsic size without losing detail.
			return (
				/\.svg(?:[?#]|$)/i.test(url) || Math.max(image.naturalWidth, image.naturalHeight) >= 64
			);
		}, upload.logo);
		if (!loaded) return null;
		return { ...upload, bytes: await capture(page), weak: false };
	} catch {
		return null;
	} finally {
		await page.close().catch(() => {});
	}
}

async function findLogo(context, { org, link, company, ...target }) {
	const usable = (suffix) => !rejected.has(`${target.slug}-${suffix}`);
	const linked =
		link &&
		usable('linked') &&
		(await fromUpload(context, {
			suffix: 'linked',
			page: link.page ?? link.website,
			logo: link.logo,
			title: target.operator
		}));
	if (linked) return linked;
	const own =
		org &&
		usable('peeringdb') &&
		(await fromUpload(context, {
			suffix: 'peeringdb',
			page: `https://www.peeringdb.com/org/${org.id}`,
			logo: org.logo,
			title: org.names[0]
		}));
	if (own) return own;
	const site = usable('official') ? await fromWebsite(context, target) : null;
	if (site && !site.weak) return site;
	const listed =
		company &&
		usable('datacentermap') &&
		(await fromUpload(context, {
			suffix: 'datacentermap',
			page: `https://www.datacentermap.com/c/${company.link}/`,
			logo: `https://static.datacentermap.com/company/${company.link}/${company.logo}`,
			title: company.link
		}));
	return listed || site;
}

const targets = await loadTargets();
const todo = targets.filter(({ slug }) => {
	const file = join(ENTRIES, `${slug}.json`);
	// A rejected image sends the operator to its next source.
	return only.length > 0 || !existsSync(file) || rejected.has(readJson(file).entry?.key);
});
console.log(
	`${targets.length} operators without a logo have a source, ${todo.length} not read yet`
);

const browser = await chromium.launch({ channel: 'chromium' });
let next = 0;
let done = 0;
let found = 0;
await Promise.all(
	Array.from({ length: workers }, async () => {
		for (let target = todo[next++]; target; target = todo[next++]) {
			const context = await browser.newContext({
				userAgent: UA,
				viewport: { width: 1440, height: 900 },
				deviceScaleFactor: 3,
				locale: 'en-US',
				ignoreHTTPSErrors: true,
				// Only for the capture style, which a page's own policy would drop.
				bypassCSP: true
			});
			const result = await findLogo(context, target).catch(() => null);
			await context.close().catch(() => {});
			const saved = {
				ok: false,
				operator: target.operator,
				sites: target.sites,
				hosts: target.hosts
			};
			if (result) {
				const key = `${target.slug}-${result.suffix}`;
				for (const ext of ['jpg', 'webp', 'gif', 'avif'])
					rmSync(join(SOURCE, `${key}.${ext}`), { force: true });
				writeFileSync(join(SOURCE, `${key}.png`), result.bytes);
				Object.assign(saved, {
					ok: true,
					weak: result.weak,
					title: result.title,
					entry: {
						key,
						name: target.operator,
						page: result.page,
						logo: result.logo,
						path: `/logos/operators/${key}.webp`,
						color: `/logos/color/${key}.webp`
					}
				});
				found++;
			}
			writeFileSync(join(ENTRIES, `${target.slug}.json`), JSON.stringify(saved, null, 1));
			if (++done % 50 === 0) console.log(`${done}/${todo.length}: ${found} logos`);
		}
	})
);
await browser.close();

// Earlier entries stay, whatever found them; a rejected image never comes back from the cache.
const catalog = readJson(OUT);
const byKey = new Map(catalog.entries.map((entry) => [entry.key, entry]));
for (const file of readdirSync(ENTRIES)) {
	const saved = readJson(join(ENTRIES, file));
	if (saved.ok && !rejected.has(saved.entry.key)) byKey.set(saved.entry.key, saved.entry);
}
const entries = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
writeFileSync(
	OUT,
	`${JSON.stringify({ source: catalog.source, accessed: new Date().toISOString().slice(0, 10), entries }, null, 1)}\n`
);
console.log(`${entries.length} official operator logos in ${OUT}, ${found} new this run`);
