// Pictures for link previews, made after `vite build`: `build/social/<CC>.png` for every country
// with sites, `default.png`, and `build/og/<slug>.webp` for every indexed site.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
import {
	type Facility,
	IdMapSchema,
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
const cards = decodeSites(index, profile)
	.filter((site) => named.has(site.id))
	.flatMap((site) => {
		const slug = slugs.get(site.id);
		if (!slug) return [];
		return [
			{
				slug,
				name: site.name ?? site.operator ?? 'Unnamed site',
				operator: site.name && site.operator ? site.operator : '',
				place: placeOf(site),
				status: STATUS_LABEL[site.status],
				precision: `${PRECISION_LABEL[site.precision]} precision`,
				fact: site.capacityMw ? `${number.format(site.capacityMw)} MW` : '',
				precisionKind: site.precision,
				operating: site.status === 'operating'
			}
		];
	});

await page.close();
const WORKERS = 6;
const workers = await Promise.all(
	Array.from({ length: WORKERS }, async () => {
		const worker = await browser.newPage({ viewport: { width: 1200, height: 630 } });
		await worker.setContent(
			`<style>${STYLE}</style><canvas id="og" width="1200" height="630"></canvas>`
		);
		await worker.evaluate(() =>
			Promise.all([
				document.fonts.load('500 34px Mono'),
				document.fonts.load('700 34px Mono'),
				document.fonts.ready
			])
		);
		await worker.evaluate(() => {
			type Card = {
				slug: string;
				name: string;
				operator: string;
				place: string;
				status: string;
				precision: string;
				fact: string;
				precisionKind: string;
				operating: boolean;
			};
			const canvas = document.getElementById('og') as HTMLCanvasElement;
			const ctx = canvas.getContext('2d');
			if (!ctx) throw new Error('No 2D canvas');
			const css = getComputedStyle(document.documentElement);
			const color = (name: string) => css.getPropertyValue(name).trim();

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

			const marker = (kind: string, x: number, y: number, operating: boolean) => {
				const paint = operating ? color('--site') : color('--notice');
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

			(window as unknown as { renderCards: (cards: Card[]) => string[] }).renderCards = (batch) => {
				return batch.map((card) => {
					ctx.fillStyle = color('--ground');
					ctx.fillRect(0, 0, 1200, 630);
					ctx.textBaseline = 'alphabetic';

					ctx.fillStyle = color('--signal');
					ctx.font = '700 30px Mono, sans-serif';
					ctx.fillText('DCLASSIFIED', 64, 86);
					ctx.fillStyle = color('--muted');
					ctx.font = '500 24px Mono, sans-serif';
					ctx.textAlign = 'right';
					ctx.fillText(card.place, 1136, 86);
					ctx.textAlign = 'left';

					let size = 78;
					let lines: string[] = [];
					for (; size >= 42; size -= 4) {
						ctx.font = `700 ${size}px Mono, sans-serif`;
						lines = wrap(card.name, 1072, 3);
						if (lines.length * size * 1.12 <= 290) break;
					}
					ctx.fillStyle = color('--text');
					ctx.font = `700 ${size}px Mono, sans-serif`;
					const titleBottom = 190 + lines.length * size * 1.12;
					lines.forEach((line, i) => ctx.fillText(line, 64, 190 + (i + 1) * size * 1.12));

					ctx.fillStyle = color('--muted');
					ctx.font = '500 32px Mono, sans-serif';
					ctx.fillText(card.operator, 64, titleBottom + 56);
					ctx.fillText(card.place, 64, titleBottom + 100);

					const baseline = 546;
					marker(card.precisionKind, 64, baseline, card.operating);
					ctx.fillStyle = color('--text');
					ctx.font = '700 34px Mono, sans-serif';
					const status = card.fact ? `${card.status} · ${card.fact}` : card.status;
					ctx.fillText(status, 104, baseline);
					ctx.fillStyle = color('--muted');
					ctx.font = '500 24px Mono, sans-serif';
					ctx.fillText(card.precision, 64, 594);
					ctx.textAlign = 'right';
					ctx.fillText('dclassified.hiiruki.moe', 1136, 594);
					ctx.textAlign = 'left';
					return canvas.toDataURL('image/webp', 0.82);
				});
			};
		});
		return worker;
	})
);

// Cards are deterministic for the same data, so a local rebuild keeps what is already there.
const wanted = new Set(cards.map(({ slug }) => `${slug}.webp`));
if (existsSync(OG)) {
	for (const file of readdirSync(OG)) {
		if (!wanted.has(file)) rmSync(`${OG}/${file}`, { recursive: true, force: true });
	}
}
mkdirSync(OG, { recursive: true });
const BATCH = 100;
let cursor = 0;
await Promise.all(
	workers.map(async (worker) => {
		for (;;) {
			const start = cursor;
			cursor += BATCH;
			if (start >= cards.length) return;
			const batch = cards
				.slice(start, start + BATCH)
				.filter(({ slug }) => !existsSync(`${OG}/${slug}.webp`));
			if (batch.length === 0) continue;
			const urls = await worker.evaluate(
				(items) =>
					(window as unknown as { renderCards: (cards: typeof items) => string[] }).renderCards(
						items
					),
				batch
			);
			urls.forEach((url, i) => {
				const slug = batch[i]?.slug;
				if (!slug) return;
				const base64 = url.slice(url.indexOf(',') + 1);
				writeFileSync(`${OG}/${slug}.webp`, Buffer.from(base64, 'base64'));
			});
		}
	})
);

await browser.close();
console.log(`${byCountry.size + 1} social images, ${cards.length} site cards`);
