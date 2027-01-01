// Pictures for link previews, made after `vite build`: `build/social/<CC>.png` for every country
// with sites, `default.png`, and `build/og/<slug>.webp` for every indexed site.
import { createHash } from 'node:crypto';
import {
	constants,
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { createServer } from 'node:http';
import { basename, join } from 'node:path';
import { chromium } from '@playwright/test';
import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
import {
	type Facility,
	IdMapSchema,
	LogosSchema,
	SiteIndexSchema,
	SiteProfileSchema
} from '#lib/data/schema.ts';
import { decodeSites, type Site } from '#lib/data/sites.ts';
import * as v from 'valibot';
import {
	type Borders,
	createFrame,
	decodeRing,
	type Frame,
	frameOf,
	type LonLat,
	STAGE
} from './social/geo.ts';

const OUT = 'build/social';
const OG = 'build/og';
/** Site cards by the hash of what they show, kept between builds: drawing them all takes minutes. */
const CARDS = 'node_modules/.cache/site-cards';
/** Width of the text left of the map, and the advance of its font in em. */
const COLUMN = 450;
const ADVANCE = 0.58;

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const font = (weight: number) =>
	read(
		`../node_modules/@fontsource/sometype-mono/files/sometype-mono-latin-${weight}-normal.woff2`
	).toString('base64');

interface Land {
	code: string;
	ring: LonLat[];
	/** Whether the line from the previous point to this one is a coast or a border. */
	drawn: boolean[];
}

function readLand(): Land[] {
	const borders: Borders = JSON.parse(read('social/borders.json').toString());
	const seen = new Map<string, number>();
	const land = Object.entries(borders).flatMap(([code, text]) =>
		text.split(' ').map((encoded) => {
			const ring = decodeRing(encoded);
			const edges = ring.map((point, i) => [code, point, ring.at(i - 1)].map(String).sort().join());
			for (const edge of edges) seen.set(edge, (seen.get(edge) ?? 0) + 1);
			return { code, ring, edges };
		})
	);
	return land.map(({ code, ring, edges }) => ({
		code,
		ring,
		drawn: ring.map(([lon], i) => {
			// Natural Earth cuts land at the antimeridian, and some countries into parts.
			const isCut = Math.abs(lon) === 180 && Math.abs(ring.at(i - 1)?.[0] ?? 0) === 180;
			return !isCut && seen.get(edges[i] ?? '') === 1;
		})
	}));
}

/** The area and the lines of some land as SVG paths, or null when none of it is in the picture. */
function paths({ ring, drawn }: Land, frame: Frame): { area: string; lines: string } | null {
	const places = ring.map(frame.toPixel);
	const xs = places.map(({ x }) => x);
	const ys = places.map(({ y }) => y);
	const isOutside =
		Math.min(...xs) > 1200 || Math.max(...xs) < 0 || Math.min(...ys) > 630 || Math.max(...ys) < 0;
	if (isOutside || !places.some(({ visible }) => visible)) return null;

	let area = '';
	let lines = '';
	let isDown = false;
	places.forEach((place, i) => {
		const at = `${place.x.toFixed(1)} ${place.y.toFixed(1)}`;
		area += `${i ? 'L' : 'M'}${at}`;
		const from = places.at(i - 1);
		if (!drawn[i] || !from || !(place.visible || from.visible)) {
			isDown = false;
			return;
		}
		if (!isDown) lines += `M${from.x.toFixed(1)} ${from.y.toFixed(1)}`;
		lines += `L${at}`;
		isDown = true;
	});
	return { area: `${area}z`, lines };
}

/** Square for a building, circle for an address, hollow for an area, as on the map. */
function marker({ precision, status }: Site, x: number, y: number, size: number): string {
	const color = status === 'operating' ? 'site' : 'notice';
	const at = `cx="${x.toFixed(1)}" cy="${y.toFixed(1)}"`;
	if (precision === 'city' || precision === 'country') {
		const r = size * (precision === 'city' ? 0.8 : 1.1);
		const dash = (2 * Math.PI * r) / 8;
		return `<circle ${at} r="${r}" class="area ${color}" stroke-width="${size / 6}" stroke-dasharray="${dash * 0.62} ${dash * 0.38}"/>`;
	}
	if (precision === 'address') return `<circle ${at} r="${size / 2}" class="${color}"/>`;
	return `<rect x="${(x - size / 2).toFixed(1)}" y="${(y - size / 2).toFixed(1)}" width="${size}" height="${size}" class="${color}"/>`;
}

function map(land: Land[], sites: Site[], frame: Frame, code: string | null): string {
	let others = '';
	let own = '';
	let lines = '';
	let ownLines = '';
	for (const piece of land) {
		const path = paths(piece, frame);
		if (!path) continue;
		if (piece.code === code) {
			own += path.area;
			ownLines += path.lines;
		} else {
			others += path.area;
			lines += path.lines;
		}
	}
	// Many sites need small dots to stay apart, few need large ones to be found.
	const size =
		sites.length > 5000
			? 6
			: sites.length > 1000
				? 8
				: sites.length > 150
					? 10
					: sites.length > 30
						? 14
						: 20;
	const dots = sites
		.toSorted((a, b) => Number(isArea(b)) - Number(isArea(a)))
		.map((site) => {
			const { x, y, visible } = frame.toPixel(site.position);
			return visible ? marker(site, x, y, size) : '';
		});
	return `<path class="land" d="${others}"/><path class="line" d="${lines}"/>
		<path class="own" d="${own}"/><path class="own-line" d="${ownLines}"/>${dots.join('')}`;
}

const isArea = ({ precision }: Site) => precision === 'city' || precision === 'country';
const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** What a number of sites counts. A cloud region stands for buildings nobody names. */
function unit(count: number, regions: number): string {
	const plural = count === 1 ? '' : 's';
	if (regions === 0) return `data center${plural}`;
	if (regions === count) return `cloud region${plural}`;
	return 'data centers<br>and cloud regions';
}

/** The largest size at which a name fits the column in whole words and the given height. */
function titleSize(name: string, height: number): number {
	const words = name.split(/[ -]/).map((word) => word.length);
	for (let size = 88; ; size -= 4) {
		const perLine = Math.floor(COLUMN / (size * ADVANCE));
		let lines = 1;
		let used = 0;
		for (const length of words) {
			if (used && used + 1 + length > perLine) {
				lines++;
				used = 0;
			}
			used += length + (used ? 1 : 0);
		}
		if (Math.max(...words) <= perLine && lines * size <= height) return size;
	}
}

function picture(title: string, height: number, count: number, what: string, drawing: string) {
	return `<svg viewBox="0 0 1200 630" width="1200" height="630">${drawing}</svg>
		<div class="fade"></div>
		<main>
			<p class="wordmark">DCLASSIFIED</p>
			<h1 style="font-size:${titleSize(title, height)}px">${escapeHtml(title)}</h1>
			<p class="count"><b>${count.toLocaleString('en')}</b>${what}</p>
			<p class="credit">© OpenStreetMap<br>openstreetmap.org/copyright</p>
		</main>`;
}

const STYLE = `
	${read('../src/lib/styles/tokens.css')}
	@font-face { font-family: Mono; font-weight: 500; src: url(data:font/woff2;base64,${font(500)}) }
	@font-face { font-family: Mono; font-weight: 700; src: url(data:font/woff2;base64,${font(700)}) }
	* { margin: 0; box-sizing: border-box }
	body { width: 1200px; height: 630px; overflow: hidden; background: var(--ground); color: var(--text); font: 500 34px/1.2 Mono }
	svg, .fade, main { position: absolute; inset: 0 }
	.sea { fill: var(--water) }
	.land, .own { fill-rule: evenodd }
	.land { fill: var(--ground) }
	.line { fill: none; stroke: var(--mass); stroke-width: 1.5; stroke-linejoin: round }
	.own { fill: var(--panel) }
	.own-line { fill: none; stroke: var(--signal); stroke-width: 3; stroke-linejoin: round }
	.site { fill: var(--site); stroke: var(--ground) }
	.notice { fill: var(--notice); stroke: var(--ground) }
	.area { fill: none }
	.area.site { stroke: var(--site) }
	.area.notice { stroke: var(--notice) }
	.fade { background: linear-gradient(90deg, var(--ground) 430px, transparent 540px) }
	main { left: 64px; top: 48px; bottom: 48px; width: ${COLUMN}px; display: flex; flex-direction: column }
	.wordmark { font-weight: 700; letter-spacing: 0.08em }
	h1 { margin-top: auto; font-weight: 700; line-height: 1; }
	.count { margin: 28px 0 auto }
	.count b { display: block; color: var(--site); font-size: 80px; line-height: 1 }
	.credit { color: var(--muted); font-size: 24px }
`;

const land = readLand();
const sites = decodeSites(JSON.parse(read('../static/data/index.json').toString()));
const byCountry = Map.groupBy(sites, ({ country }) => country);
const details: Facility[] = readdirSync(new URL('../static/data/details', import.meta.url))
	.filter((name) => name.endsWith('.json'))
	.flatMap((file) => JSON.parse(read(`../static/data/details/${file}`).toString()));
const regions = new Set(details.filter(({ kind }) => kind === 'region').map(({ id }) => id));
/** Same rule as `isIndexed` on a site page: a name and no removal. */
const named = new Set(
	details
		.filter(({ removed, name, operator }) => removed === null && name.length + operator.length > 0)
		.map(({ id }) => id)
);
const describe = (some: Site[]) =>
	unit(some.length, some.filter(({ id }) => regions.has(id)).length);

const browser = await chromium.launch({ channel: 'chromium' }).catch((error: Error) => {
	if (!error.message.includes("Executable doesn't exist")) throw error;
	console.error('No browser for the social images: pnpm exec playwright install chromium');
	process.exit(1);
});
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>${STYLE}</style><body></body>`);
await page.evaluate(() =>
	Promise.all([document.fonts.load('500 34px Mono'), document.fonts.load('700 34px Mono')])
);
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

async function shoot(name: string, html: string) {
	await page.evaluate((content) => {
		document.body.innerHTML = content;
	}, html);
	await page.screenshot({ path: `${OUT}/${name}.png` });
}

for (const [code, own] of byCountry) {
	const rings = land.filter((piece) => piece.code === code).map(({ ring }) => ring);
	const frame = frameOf(
		rings,
		own.map(({ position }) => position)
	);
	await shoot(
		code,
		picture(
			countryName(code),
			200,
			own.length,
			describe(own),
			`<path class="sea" d="M0 0h1200v630H0z"/>${map(land, own, frame, code)}`
		)
	);
}

const radius = STAGE.height / 2;
const globe = createFrame([10, 46], 180 / Math.PI / radius, 'globe');
await shoot(
	'default',
	picture(
		'The cloud has an address.',
		120,
		sites.length,
		`${describe(sites)}<br>in ${byCountry.size} countries`,
		`<circle class="sea" cx="${STAGE.x + STAGE.width / 2}" cy="${STAGE.y + radius}" r="${radius}"/>${map(land, sites, globe, null)}`
	)
);
// One card per indexed site. Typographic on purpose: the map of a country is already a picture,
// and a card of one site needs to be fast to draw for every site.
const index = v.parse(SiteIndexSchema, JSON.parse(read('../static/data/index.json').toString()));
const profile = v.parse(
	SiteProfileSchema,
	JSON.parse(read('../static/data/profile.json').toString())
);
const slugs = new Map(
	v
		.parse(IdMapSchema, JSON.parse(read('../data/ids.json').toString()))
		.map(({ id, slug }) => [id, slug])
);
const number = new Intl.NumberFormat('en');
const placeOf = (site: Site) => {
	const nation = countryName(site.country);
	return site.city && site.city !== nation ? `${site.city}, ${nation}` : nation;
};
const operatorLogos = new Map(
	Object.entries(
		v.parse(LogosSchema, JSON.parse(read('../static/data/logos.json').toString()))
	).flatMap(([operator, logo]) => {
		const slug = basename(logo.path, '.webp');
		return existsSync(`data/logos/operators/${slug}.webp`) ? [[operator, slug]] : [];
	})
);
const cards = decodeSites(index, profile)
	.filter((site) => named.has(site.id))
	.flatMap((site) => {
		const slug = slugs.get(site.id);
		if (!slug) return [];
		const title = site.name ?? site.operator ?? 'Unnamed site';
		const repeatsOperator =
			site.name && site.operator
				? title.toLowerCase().startsWith(site.operator.toLowerCase())
				: true;
		const facts = [
			site.yearBuilt ? `Built ${site.yearBuilt}` : '',
			site.tier ?? '',
			site.pue ? `PUE ${site.pue}` : ''
		].filter(Boolean);
		return [
			{
				slug,
				name: title,
				operator: site.operator && !repeatsOperator ? site.operator : '',
				logo: site.operator ? (operatorLogos.get(site.operator) ?? '') : '',
				place: placeOf(site),
				status: STATUS_LABEL[site.status],
				precision: `${PRECISION_LABEL[site.precision]} precision`,
				fact: site.capacityMw ? `${number.format(site.capacityMw)} MW` : '',
				facts: facts.join(' · '),
				precisionKind: site.precision,
				operating: site.status === 'operating'
			}
		];
	});
await page.close();
const logoDir = 'data/logos/operators';
const server = createServer((request, response) => {
	const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
	if (pathname === '/') {
		response.setHeader('content-type', 'text/html; charset=utf-8');
		response.end(
			`<!doctype html><meta charset="utf-8"><style>${STYLE}</style><canvas id="og" width="1200" height="630"></canvas>`
		);
		return;
	}
	if (pathname.startsWith('/logos/operators/')) {
		const file = join(logoDir, basename(pathname));
		if (existsSync(file)) {
			response.setHeader('content-type', 'image/webp');
			response.setHeader('cache-control', 'public, max-age=3600');
			response.end(readFileSync(file));
			return;
		}
	}
	response.statusCode = 404;
	response.end('Not found');
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
const context = await browser.newContext({ viewport: { width: 1200, height: 630 } });
const WORKERS = 6;
const workers = await Promise.all(
	Array.from({ length: WORKERS }, async () => {
		const worker = await context.newPage();
		await worker.goto(origin);
		await worker.evaluate(() =>
			Promise.all([
				document.fonts.load('500 34px Mono'),
				document.fonts.load('700 34px Mono'),
				document.fonts.load('500 22px Mono'),
				document.fonts.load('700 26px Mono'),
				document.fonts.ready
			])
		);
		await worker.evaluate(() => {
			type Card = {
				slug: string;
				name: string;
				operator: string;
				logo: string;
				place: string;
				status: string;
				precision: string;
				fact: string;
				facts: string;
				precisionKind: string;
				operating: boolean;
			};
			const canvas = document.getElementById('og') as HTMLCanvasElement;
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('No 2D canvas');
			const css = getComputedStyle(document.documentElement);
			const color = (name: string) => css.getPropertyValue(name).trim();
			const palette = {
				ground: color('--ground'),
				text: color('--text'),
				muted: color('--muted'),
				line: color('--line'),
				signal: color('--signal'),
				site: color('--site'),
				notice: color('--notice')
			};

			const wrap = (text: string, maxWidth: number, maxLines: number) => {
				const words = text.split(/\s+/).filter(Boolean);
				const lines: string[] = [];
				let line = '';
				for (const word of words) {
					const next = line ? `${line} ${word}` : word;
					if (line && ctx.measureText(next).width > maxWidth) {
						lines.push(line);
						line = word;
					} else {
						line = next;
					}
				}
				if (line) lines.push(line);
				if (lines.length > maxLines) {
					lines.length = maxLines;
					let last = lines[maxLines - 1] ?? '';
					while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
						last = last.slice(0, -1);
					}
					lines[maxLines - 1] = `${last.trimEnd()}…`;
				}
				return lines;
			};

			const fit = (text: string, maxWidth: number) => {
				if (ctx.measureText(text).width <= maxWidth) return text;
				let out = text;
				while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
					out = out.slice(0, -1);
				}
				return `${out.trimEnd()}…`;
			};

			const logoCache = new Map<string, ImageBitmap | null>();
			const loadLogo = async (slug: string) => {
				if (!logoCache.has(slug)) {
					let bitmap: ImageBitmap | null = null;
					try {
						const response = await fetch(`/logos/operators/${encodeURIComponent(slug)}.webp`);
						if (response.ok) bitmap = await createImageBitmap(await response.blob());
					} catch {
						bitmap = null;
					}
					logoCache.set(slug, bitmap);
				}
				return logoCache.get(slug) ?? null;
			};

			// Blueprint grid and a server rack elevation, drawn once per worker page.
			const background = document.createElement('canvas');
			background.width = 1200;
			background.height = 630;
			const b = background.getContext('2d');
			if (!b) throw new Error('No background canvas');
			b.fillStyle = palette.ground;
			b.fillRect(0, 0, 1200, 630);
			b.save();
			b.strokeStyle = palette.line;
			b.lineWidth = 1;
			b.globalAlpha = 0.055;
			b.beginPath();
			for (let x = 0.5; x < 1200; x += 40) {
				b.moveTo(x, 0);
				b.lineTo(x, 630);
			}
			for (let y = 0.5; y < 630; y += 40) {
				b.moveTo(0, y);
				b.lineTo(1200, y);
			}
			b.stroke();
			b.globalAlpha = 0.09;
			b.beginPath();
			for (let x = 0.5; x < 1200; x += 160) {
				b.moveTo(x, 0);
				b.lineTo(x, 630);
			}
			for (let y = 0.5; y < 630; y += 160) {
				b.moveTo(0, y);
				b.lineTo(1200, y);
			}
			b.stroke();
			b.restore();

			b.save();
			const signal = palette.signal;
			const rackA = 836;
			const rackB = 990;
			const rackY = 164;
			const rackW = 128;
			const rackH = 272;
			b.strokeStyle = signal;
			b.lineWidth = 1.5;
			for (const [index, x] of [rackA, rackB].entries()) {
				b.globalAlpha = 0.32;
				b.strokeRect(x + 0.5, rackY + 0.5, rackW, rackH);
				b.globalAlpha = 0.2;
				b.strokeRect(x + 10.5, rackY + 10.5, rackW - 21, rackH - 21);
				const padTop = 28;
				const padBottom = 18;
				const units = 10;
				const unitH = (rackH - padTop - padBottom) / units;
				for (let u = 0; u < units; u++) {
					const uy = rackY + padTop + u * unitH;
					if (u === 2 || u === 7) {
						b.globalAlpha = 0.08;
						b.fillStyle = signal;
						b.fillRect(x + 16, uy + 3, rackW - 32, unitH - 6);
					}
					b.globalAlpha = 0.22;
					b.strokeRect(x + 16.5, uy + 3.5, rackW - 33, unitH - 7);
					b.globalAlpha = 0.15;
					for (let v = 0; v < 4; v++) {
						b.beginPath();
						b.moveTo(x + rackW - 46 + v * 6 + 0.5, uy + 7.5);
						b.lineTo(x + rackW - 46 + v * 6 + 0.5, uy + unitH - 7.5);
						b.stroke();
					}
					b.globalAlpha = 0.75;
					b.fillStyle = u === 2 ? palette.site : signal;
					b.fillRect(x + 23, uy + unitH / 2 - 2, 3, 3);
					b.globalAlpha = 0.4;
					b.fillStyle = signal;
					b.fillRect(x + 30, uy + unitH / 2 - 2, 3, 3);
				}
				b.globalAlpha = 0.55;
				b.fillStyle = signal;
				b.font = '500 11px Mono, sans-serif';
				b.textAlign = 'center';
				b.fillText(`R-0${index + 1}`, x + rackW / 2, rackY - 12);
				b.textAlign = 'left';
			}
			b.strokeStyle = signal;
			b.globalAlpha = 0.3;
			b.lineWidth = 1;
			b.beginPath();
			b.moveTo(rackA + 0.5, rackY - 32.5);
			b.lineTo(rackB + rackW + 0.5, rackY - 32.5);
			for (const x of [rackA, rackA + rackW, rackB, rackB + rackW]) {
				b.moveTo(x + 0.5, rackY - 38.5);
				b.lineTo(x + 0.5, rackY - 26.5);
			}
			b.stroke();
			b.beginPath();
			b.moveTo(rackA - 24.5, rackY + 0.5);
			b.lineTo(rackA - 24.5, rackY + rackH + 0.5);
			for (const y of [rackY, rackY + rackH]) {
				b.moveTo(rackA - 30.5, y + 0.5);
				b.lineTo(rackA - 18.5, y + 0.5);
			}
			b.stroke();
			const floorY = rackY + rackH + 12;
			b.globalAlpha = 0.28;
			b.beginPath();
			b.moveTo(rackA - 24.5, floorY + 0.5);
			b.lineTo(rackB + rackW + 22.5, floorY + 0.5);
			b.stroke();
			b.globalAlpha = 0.12;
			b.beginPath();
			for (let x = rackA - 20; x < rackB + rackW + 20; x += 12) {
				b.moveTo(x + 0.5, floorY + 1);
				b.lineTo(x - 10 + 0.5, floorY + 13);
			}
			b.stroke();
			const cross = (x: number, y: number, size = 6) => {
				b.beginPath();
				b.moveTo(x - size, y + 0.5);
				b.lineTo(x + size, y + 0.5);
				b.moveTo(x + 0.5, y - size);
				b.lineTo(x + 0.5, y + size);
				b.stroke();
			};
			b.globalAlpha = 0.3;
			cross(rackA - 24, rackY - 32);
			cross(rackB + rackW + 22, rackY - 32);
			cross(rackA - 24, floorY + 12);
			cross(rackB + rackW + 22, floorY + 12);
			b.restore();

			b.save();
			b.textBaseline = 'alphabetic';
			b.fillStyle = palette.signal;
			b.font = '700 27px Mono, sans-serif';
			(b as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '2px';
			b.fillText('DCLASSIFIED', 64, 78);
			const wordmarkWidth = b.measureText('DCLASSIFIED').width;
			(b as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '1px';
			b.fillStyle = palette.muted;
			b.globalAlpha = 0.75;
			b.font = '500 14px Mono, sans-serif';
			b.fillText('// DATA CENTER RECORD', 64 + wordmarkWidth + 14, 77);
			b.globalAlpha = 1;
			(b as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
			b.strokeStyle = palette.line;
			b.lineWidth = 1;
			b.globalAlpha = 0.45;
			b.beginPath();
			b.moveTo(64, 104.5);
			b.lineTo(1136, 104.5);
			b.stroke();
			b.globalAlpha = 0.3;
			b.beginPath();
			b.moveTo(64, 480.5);
			b.lineTo(1136, 480.5);
			b.stroke();
			b.restore();

			const marker = (kind: string, x: number, y: number, operating: boolean) => {
				const paint = operating ? palette.site : palette.notice;
				ctx.save();
				ctx.strokeStyle = paint;
				ctx.fillStyle = paint;
				ctx.lineWidth = 4;
				if (kind === 'building') {
					ctx.fillRect(x, y - 15, 18, 18);
				} else if (kind === 'address') {
					ctx.beginPath();
					ctx.arc(x + 9, y - 6, 9, 0, Math.PI * 2);
					ctx.fill();
				} else {
					ctx.setLineDash(kind === 'city' ? [8, 5] : [4, 5]);
					ctx.beginPath();
					ctx.arc(x + 9, y - 6, 11, 0, Math.PI * 2);
					ctx.stroke();
				}
				ctx.restore();
			};

			const draw = (card: Card, logo: ImageBitmap | null) => {
				ctx.drawImage(background, 0, 0);
				ctx.textBaseline = 'alphabetic';
				ctx.textAlign = 'left';

				ctx.fillStyle = palette.muted;
				ctx.font = '500 22px Mono, sans-serif';
				ctx.textAlign = 'right';
				ctx.fillText(fit(card.place, 500), 1136, 78);
				ctx.textAlign = 'left';

				let size = 84;
				let lines: string[] = [];
				for (; size >= 44; size -= 2) {
					ctx.font = `700 ${size}px Mono, sans-serif`;
					lines = wrap(card.name, 740, 3);
					if (lines.length * size * 1.06 <= 190) break;
				}
				const lineHeight = size * 1.06;
				const titleHeight = lines.length * lineHeight;
				const hasRow = Boolean(card.operator || logo);
				const rowHeight = hasRow ? 44 : 0;
				const factsHeight = card.facts ? 26 : 0;
				const afterTitle = hasRow ? 26 : card.facts ? 18 : 0;
				const afterRow = card.facts ? (hasRow ? 14 : 18) : 0;
				const blockHeight = titleHeight + afterTitle + rowHeight + afterRow + factsHeight;
				const startY = 126 + Math.max(0, (460 - 126 - blockHeight) / 2);

				ctx.fillStyle = palette.text;
				ctx.font = `700 ${size}px Mono, sans-serif`;
				ctx.textBaseline = 'top';
				lines.forEach((line, i) => ctx.fillText(line, 64, startY + i * lineHeight));
				ctx.textBaseline = 'alphabetic';

				let cursorY = startY + titleHeight;
				if (hasRow) {
					cursorY += afterTitle;
					const rowCenter = cursorY + rowHeight / 2;
					let x = 64;
					if (logo) {
						const scale = Math.min(220 / logo.width, 44 / logo.height);
						const dw = logo.width * scale;
						const dh = logo.height * scale;
						ctx.save();
						ctx.globalAlpha = 0.95;
						ctx.drawImage(logo, x, rowCenter - dh / 2, dw, dh);
						ctx.restore();
						x += dw + 16;
					}
					if (card.operator) {
						ctx.fillStyle = palette.text;
						ctx.font = '500 26px Mono, sans-serif';
						ctx.textBaseline = 'middle';
						ctx.fillText(fit(card.operator, Math.max(120, 800 - x)), x, rowCenter + 1);
						ctx.textBaseline = 'alphabetic';
					}
					cursorY += rowHeight;
				}

				if (card.facts) {
					cursorY += afterRow;
					ctx.fillStyle = palette.muted;
					ctx.font = '500 22px Mono, sans-serif';
					ctx.fillText(fit(card.facts, 700), 64, cursorY + 18);
					cursorY += factsHeight;
				}

				const baseline = 540;
				marker(card.precisionKind, 64, baseline, card.operating);
				ctx.fillStyle = palette.text;
				ctx.font = '700 30px Mono, sans-serif';
				const status = card.fact ? `${card.status} · ${card.fact}` : card.status;
				ctx.fillText(status, 104, baseline);
				ctx.fillStyle = palette.muted;
				ctx.font = '500 22px Mono, sans-serif';
				ctx.fillText(card.precision, 64, 592);
				ctx.textAlign = 'right';
				ctx.fillText('dclassified.hiiruki.moe', 1136, 592);
				ctx.textAlign = 'left';
				return canvas.toDataURL('image/webp', 0.82);
			};

			(window as unknown as { renderCards: (cards: Card[]) => Promise<string[]> }).renderCards =
				async (batch) => {
					const needed = [...new Set(batch.map((card) => card.logo).filter(Boolean))];
					await Promise.all(needed.map((slug) => loadLogo(slug)));
					return batch.map((card) =>
						draw(card, card.logo ? (logoCache.get(card.logo) ?? null) : null)
					);
				};
		});
		return worker;
	})
);

// A card is named after everything that shapes it: this file, the styles, the browser, the logo and
// the facts.
const drawing = createHash('sha256')
	.update(read('social-images.ts'))
	.update(STYLE)
	.update(browser.version())
	.digest('hex');
const logoHashes = new Map(
	[...new Set(cards.map(({ logo }) => logo).filter(Boolean))].map((slug) => [
		slug,
		createHash('sha256')
			.update(readFileSync(`${logoDir}/${slug}.webp`))
			.digest('hex')
	])
);
const drawn = cards.map((card) => {
	const hash = createHash('sha256')
		.update(JSON.stringify([drawing, logoHashes.get(card.logo), card]))
		.digest('hex');
	return { slug: card.slug, card, file: `${CARDS}/${hash}.webp` };
});
mkdirSync(CARDS, { recursive: true });
const wanted = new Set(drawn.map(({ file }) => basename(file)));
for (const file of readdirSync(CARDS)) if (!wanted.has(file)) rmSync(`${CARDS}/${file}`);
const missing = drawn.filter(({ file }) => !existsSync(file));
rmSync(OG, { recursive: true, force: true });
mkdirSync(OG, { recursive: true });
const BATCH = 100;
let cursor = 0;
await Promise.all(
	workers.map(async (worker) => {
		for (;;) {
			const batch = missing.slice(cursor, cursor + BATCH);
			cursor += BATCH;
			if (batch.length === 0) return;
			const urls = await worker.evaluate(
				async (items) =>
					(
						window as unknown as { renderCards: (cards: typeof items) => Promise<string[]> }
					).renderCards(items),
				batch.map(({ card }) => card)
			);
			urls.forEach((url, i) => {
				const file = batch[i]?.file;
				if (!file) return;
				const base64 = url.slice(url.indexOf(',') + 1);
				writeFileSync(file, Buffer.from(base64, 'base64'));
			});
		}
	})
);

for (const { slug, file } of drawn) {
	copyFileSync(file, `${OG}/${slug}.webp`, constants.COPYFILE_FICLONE);
}

await browser.close();
server.close();
console.log(
	`${byCountry.size + 1} social images, ${cards.length} site cards, ${missing.length} of them drawn`
);
