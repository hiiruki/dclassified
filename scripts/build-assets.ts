// Builds the committed map and icon assets: `pnpm assets`. Only Natural Earth needs the network.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync, gzipSync } from 'node:zlib';
import { create, type Font } from 'fontkit';
import type { FeatureCollection, LineString, MultiLineString, Position } from 'geojson';
import { PbfWriter } from 'pbf';

const FONTSOURCE = 'node_modules/@fontsource';
const MAP = 'static/map';
const NATURAL_EARTH =
	'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson';

// Glyph format shared by fontnik, Font Maker and MapLibre's PBF parser.
const EM = 24;
const BUFFER = 3;
const RADIUS = 8;
const CUTOFF = 0.25;
// `top` is measured from this line above the baseline. The format carries no baseline of its own;
// 26 is what the common Noto Sans PBFs use, and closest to the glyphs MapLibre draws itself.
const ASCENDER = 26;
const CURVE_STEPS = 12;
const EDGE_LENGTH = 0.5;

const BLOCKS = [
	0x0000, // Latin
	0x0100, // Latin Extended-A, -B
	0x0200, // Latin Extended-B, IPA, modifier letters
	0x0300, // Greek
	0x0400, // Cyrillic
	0x1e00, // Latin Extended Additional: Vietnamese, Welsh, Yoruba
	0x2000 // punctuation, superscripts, currency
];

type Point = [x: number, y: number];
type Edge = [x1: number, y1: number, x2: number, y2: number];
type Face = { fonts: Font[]; scale: number; shift: number };

function loadFonts(name: string, weight: number): Font[] {
	const dir = `${FONTSOURCE}/${name}/files`;
	return readdirSync(dir)
		.filter((file) => file.endsWith(`-${weight}-normal.woff2`))
		.sort()
		.map((file) => create(readFileSync(`${dir}/${file}`)) as Font);
}

/** The outline as closed polylines in pixels, y up, baseline at 0. */
function outline(font: Font, codePoint: number, { scale, shift }: Face): Point[][] {
	const rings: Point[][] = [];
	let ring: Point[] = [];
	const point = (x: number, y: number): Point => [(x + shift) * scale, y * scale];
	for (const { command, args } of font.glyphForCodePoint(codePoint).path.commands) {
		const [a = 0, b = 0, c = 0, d = 0] = args;
		if (command === 'moveTo') {
			ring = [point(a, b)];
			rings.push(ring);
		} else if (command === 'lineTo') {
			ring.push(point(a, b));
		} else if (command === 'quadraticCurveTo') {
			const [x0, y0] = ring.at(-1) as Point;
			const [x1, y1] = point(a, b);
			const [x2, y2] = point(c, d);
			for (let step = 1; step <= CURVE_STEPS; step++) {
				const t = step / CURVE_STEPS;
				const u = 1 - t;
				ring.push([
					u * u * x0 + 2 * u * t * x1 + t * t * x2,
					u * u * y0 + 2 * u * t * y1 + t * t * y2
				]);
			}
		} else if (command !== 'closePath') {
			throw new Error(`Unexpected ${command}: every source font has TrueType outlines`);
		}
	}
	return rings;
}

function isInside(rings: Point[][], x: number, y: number): boolean {
	let winding = 0;
	for (const ring of rings) {
		let [x1, y1] = ring.at(-1) as Point;
		for (const [x2, y2] of ring) {
			const cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
			if (y1 <= y !== y2 <= y && cross > 0 === y2 > y1) winding += y2 > y1 ? 1 : -1;
			x1 = x2;
			y1 = y2;
		}
	}
	return winding !== 0;
}

/**
 * The visible edges in short pieces. Letters such as Đ and Ø are drawn as overlapping contours; an
 * edge buried inside another stroke would leave a seam in the distance field.
 */
function visibleEdges(rings: Point[][]): Edge[] {
	const edges: Edge[] = [];
	for (const ring of rings) {
		let [x1, y1] = ring.at(-1) as Point;
		for (const [x2, y2] of ring) {
			const length = Math.hypot(x2 - x1, y2 - y1);
			const pieces = Math.ceil(length / EDGE_LENGTH);
			const dx = (x2 - x1) / pieces;
			const dy = (y2 - y1) / pieces;
			const nx = (0.01 * (y2 - y1)) / length;
			const ny = (0.01 * (x1 - x2)) / length;
			for (let i = 0; i < pieces; i++) {
				const x = x1 + dx * (i + 0.5);
				const y = y1 + dy * (i + 0.5);
				if (isInside(rings, x + nx, y + ny) && isInside(rings, x - nx, y - ny)) continue;
				edges.push([x1 + dx * i, y1 + dy * i, x1 + dx * (i + 1), y1 + dy * (i + 1)]);
			}
			x1 = x2;
			y1 = y2;
		}
	}
	return edges;
}

/** Signed distance from a pixel centre to the outline, encoded the way fontnik does. */
function sample(rings: Point[][], edges: Edge[], x: number, y: number): number {
	let nearest = RADIUS * RADIUS;
	for (const [x1, y1, x2, y2] of edges) {
		const dx = x2 - x1;
		const dy = y2 - y1;
		const along = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy);
		const t = Math.min(1, Math.max(0, along));
		nearest = Math.min(nearest, (x1 + t * dx - x) ** 2 + (y1 + t * dy - y) ** 2);
	}
	const distance = (Math.sqrt(nearest) / RADIUS) * (isInside(rings, x, y) ? -1 : 1);
	return 255 - Math.min(255, Math.max(0, Math.trunc((distance + CUTOFF) * 256)));
}

function writeGlyph(rings: Point[][], codePoint: number, advance: number, pbf: PbfWriter): void {
	const xs = rings.flatMap((ring) => ring.map(([x]) => x));
	const ys = rings.flatMap((ring) => ring.map(([, y]) => y));
	const left = xs.length && Math.round(Math.min(...xs));
	const top = ys.length && Math.round(Math.max(...ys));
	const width = xs.length && Math.round(Math.max(...xs)) - left;
	const height = ys.length && top - Math.round(Math.min(...ys));

	pbf.writeVarintField(1, codePoint);
	if (width && height) {
		const edges = visibleEdges(rings);
		const stride = width + 2 * BUFFER;
		const bitmap = new Uint8Array(stride * (height + 2 * BUFFER));
		for (let i = 0; i < bitmap.length; i++) {
			const x = left - BUFFER + (i % stride) + 0.5;
			const y = top + BUFFER - Math.floor(i / stride) - 0.5;
			bitmap[i] = sample(rings, edges, x, y);
		}
		pbf.writeBytesField(2, bitmap);
	}
	pbf.writeVarintField(3, width);
	pbf.writeVarintField(4, height);
	pbf.writeSVarintField(5, left);
	pbf.writeSVarintField(6, top - ASCENDER);
	pbf.writeVarintField(7, advance);
}

function buildGlyphs(stack: string, weight: number): void {
	const primary = loadFonts('sometype-mono', weight);
	const fallback = loadFonts('noto-sans-mono', weight);
	const [main] = primary;
	const [spare] = fallback;
	if (!main || !spare) throw new Error(`Missing source fonts for ${stack}`);

	const cell = main.glyphForCodePoint(0x30).advanceWidth;
	const fit = main.capHeight / spare.capHeight;
	const faces: Face[] = [
		{ fonts: primary, scale: EM / main.unitsPerEm, shift: 0 },
		// Same capital height, centred in the same cell, so a borrowed letter sits inside a word.
		{
			fonts: fallback,
			scale: (EM / spare.unitsPerEm) * fit,
			shift: (cell / fit - spare.glyphForCodePoint(0x30).advanceWidth) / 2
		}
	];
	const advance = Math.round((cell * EM) / main.unitsPerEm);

	mkdirSync(`${MAP}/glyphs/${stack}`, { recursive: true });
	const borrowed: string[] = [];
	for (const start of BLOCKS) {
		const range = `${start}-${start + 255}`;
		const pbf = new PbfWriter();
		let count = 0;
		pbf.writeMessage(
			1,
			(_, stackPbf) => {
				stackPbf.writeStringField(1, stack);
				stackPbf.writeStringField(2, range);
				for (let codePoint = start; codePoint < start + 256; codePoint++) {
					const char = String.fromCodePoint(codePoint);
					// MapLibre draws letters with combining marks itself; controls have no shape.
					if (/[\p{C}\p{M}\p{Zl}\p{Zp}]/u.test(char)) continue;
					for (const face of faces) {
						const font = face.fonts.find((font) => font.hasGlyphForCodePoint(codePoint));
						if (!font) continue;
						const rings = outline(font, codePoint, face);
						stackPbf.writeMessage(3, (_, p) => writeGlyph(rings, codePoint, advance, p), null);
						if (face !== faces[0]) borrowed.push(char);
						count++;
						break;
					}
				}
			},
			null
		);
		writeFileSync(`${MAP}/glyphs/${stack}/${range}.pbf`, pbf.finish());
		console.log(`${stack} ${range}: ${count} glyphs`);
	}
	console.log(`${stack}: ${borrowed.length} from Noto Sans Mono\n${borrowed.join('')}`);
}

/** Area of the triangle a point makes with its neighbours, in square degrees at the equator. */
function weight(before: Position, point: Position, after: Position): number {
	const [ax = 0, ay = 0] = before;
	const [x = 0, y = 0] = point;
	const [bx = 0, by = 0] = after;
	const area = Math.abs((x - ax) * (by - ay) - (bx - ax) * (y - ay)) / 2;
	// Bytes spent on Antarctica and the high Arctic are missing where the sites are.
	const importance = y > 70 || y < -60 ? 0.05 : 1;
	return area * Math.cos((y * Math.PI) / 180) * importance;
}

/** Visvalingam: drop the least important point until every one left matters. */
function simplify(line: Position[], threshold: number): Position[] {
	const points = [...line];
	const weigh = (i: number): number => {
		const [before, point, after] = [points[i - 1], points[i], points[i + 1]];
		return before && point && after ? weight(before, point, after) : Infinity;
	};
	const weights = points.map((_, i) => weigh(i));
	for (;;) {
		let least = 0;
		weights.forEach((value, i) => {
			if (value < (weights[least] ?? Infinity)) least = i;
		});
		if ((weights[least] ?? Infinity) >= threshold) return points;
		points.splice(least, 1);
		weights.splice(least, 1);
		weights[least - 1] = weigh(least - 1);
		weights[least] = weigh(least);
	}
}

async function buildCoastline(): Promise<void> {
	const response = await fetch(`${NATURAL_EARTH}/ne_50m_coastline.geojson`);
	if (!response.ok) throw new Error(`Natural Earth answered ${response.status}`);
	const source = (await response.json()) as FeatureCollection<LineString | MultiLineString>;
	const coordinates = source.features
		.flatMap(({ geometry }) =>
			geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
		)
		.map((line) => simplify(line, 0.011).map((p) => p.map((n) => Math.round(n * 100) / 100)))
		// An island below the threshold is left as one point back and forth.
		.filter((line) => line.length > 3 || String(line[0]) !== String(line.at(-1)));
	const json = JSON.stringify({ type: 'MultiLineString', coordinates } satisfies MultiLineString);
	writeFileSync(`${MAP}/coastline.json`, json);
	console.log(`coastline: ${json.length} bytes, ${gzipSync(json).length} gzip`);
}

function token(name: string): string {
	const css = readFileSync('src/lib/styles/tokens.css', 'utf8');
	const value = css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1];
	if (!value) throw new Error(`No --${name} in tokens.css`);
	return value;
}

// The mark on a 16 unit grid: two map lines cross, and a redaction bar covers where they meet.
const ICON: [x: number, y: number, width: number, height: number, color: string][] = [
	[0, 0, 16, 16, token('ground')],
	[7, 0, 2, 16, token('signal')],
	[0, 7, 16, 2, token('signal')],
	[2, 5, 12, 6, token('ground')],
	[3, 6, 10, 4, token('site')]
];

function pngChunk(type: string, data: Uint8Array): Buffer {
	const chunk = Buffer.alloc(data.length + 12);
	chunk.writeUInt32BE(data.length, 0);
	chunk.write(type, 4, 'latin1');
	chunk.set(data, 8);
	chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), data.length + 8);
	return chunk;
}

function buildIcons(): void {
	const rects = ICON.map(
		([x, y, w, h, fill]) => `<path fill="${fill}" d="M${x} ${y}h${w}v${h}h-${w}z"/>`
	);
	writeFileSync(
		'static/favicon.svg',
		`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${rects.join('')}</svg>\n`
	);

	// Whole pixels per grid unit keep every edge sharp; the outermost units take the remainder.
	const size = 180;
	const unit = Math.floor(size / 16);
	const margin = (size - unit * 16) / 2;
	const toUnit = (pixel: number) => Math.min(15, Math.max(0, Math.floor((pixel - margin) / unit)));
	const rows = Buffer.alloc(size * (1 + size * 3));
	for (let y = 0; y < size; y++) {
		const v = toUnit(y);
		for (let x = 0; x < size; x++) {
			const u = toUnit(x);
			const hit = ICON.findLast(([l, t, w, h]) => u >= l && u < l + w && v >= t && v < t + h);
			const color = hit?.[4] ?? '';
			rows.write(color.slice(1), y * (1 + size * 3) + 1 + x * 3, 'hex');
		}
	}
	const header = Buffer.alloc(13);
	header.writeUInt32BE(size, 0);
	header.writeUInt32BE(size, 4);
	header.set([8, 2], 8);
	writeFileSync(
		'static/apple-touch-icon.png',
		Buffer.concat([
			Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
			pngChunk('IHDR', header),
			pngChunk('IDAT', deflateSync(rows, { level: 9 })),
			pngChunk('IEND', Buffer.alloc(0))
		])
	);

	const manifest = {
		name: 'DCLASSIFIED',
		short_name: 'DCLASSIFIED',
		start_url: './',
		display: 'standalone',
		background_color: token('ground'),
		theme_color: token('ground'),
		icons: [
			{ src: 'favicon.svg', type: 'image/svg+xml', sizes: 'any' },
			{ src: 'apple-touch-icon.png', type: 'image/png', sizes: '180x180' }
		]
	};
	writeFileSync('static/manifest.webmanifest', `${JSON.stringify(manifest, null, '\t')}\n`);
}

buildGlyphs('Sometype Mono Medium', 500);
buildGlyphs('Sometype Mono Bold', 700);
// The style's `font-faces` entry: MapLibre draws every script without a PBF above in the browser,
// Arabic from this file and the rest from the system.
writeFileSync(
	`${MAP}/noto-sans-arabic.woff2`,
	readFileSync(`${FONTSOURCE}/noto-sans-arabic/files/noto-sans-arabic-arabic-500-normal.woff2`)
);
writeFileSync(
	`${MAP}/OFL.txt`,
	['sometype-mono', 'noto-sans-mono', 'noto-sans-arabic']
		.map((name) => readFileSync(`${FONTSOURCE}/${name}/LICENSE`, 'utf8').trim())
		.join(`\n\n${'-'.repeat(80)}\n\n`)
		.concat('\n')
);
await buildCoastline();
buildIcons();
