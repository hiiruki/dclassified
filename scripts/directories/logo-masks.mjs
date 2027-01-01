// Downloads the original provider logos listed in data/logos.json and data/logos-baxtel.json and
// writes two cleaned variants for each: a monochrome mask (white on transparent, for adaptive tinting) under
// data/logos/operators/ and the original colours on a transparent ground under data/logos/color/.
// Both are trimmed, at most 512 px on the long edge, and stored as WebP. With R2 credentials the
// script also uploads them to logos/operators/ and logos/color/.
//
// Run: node scripts/directories/logo-masks.mjs [--no-upload] [--force] [--only=a,b]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const CATALOGS = ['data/logos.json', 'data/logos-baxtel.json', 'data/logos-official.json'].filter(
	existsSync
);
const OUT = 'data/logos/operators';
const COLOR = 'data/logos/color';
const SOURCE = 'pipeline/.cache/directories/logos-source';
const ARCHIVE = 'pipeline/.cache/directories/logos-original/datacenters';
const MAX = 512;
const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const EXT = {
	'image/jpeg': 'jpg',
	'image/png': 'png',
	'image/webp': 'webp',
	'image/gif': 'gif',
	'image/avif': 'avif'
};
const MIME = Object.fromEntries(Object.entries(EXT).map(([mime, ext]) => [ext, mime]));
// Brand marks that sit on a photo need a crop around the mark before background removal.
const CROPS = { tcix: [0.28, 0.34, 0.77, 0.64], 'city-hosting': [0.16, 0, 0.82, 1] };

const args = process.argv.slice(2);
const noUpload = args.includes('--no-upload');
const force = args.includes('--force');
const onlyArg = args.find((arg) => arg.startsWith('--only='));
const only = onlyArg ? new Set(onlyArg.slice('--only='.length).split(',').filter(Boolean)) : null;

mkdirSync(OUT, { recursive: true });
mkdirSync(COLOR, { recursive: true });
mkdirSync(SOURCE, { recursive: true });

const catalogFiles = CATALOGS.map((file) => ({
	file,
	data: JSON.parse(readFileSync(file, 'utf8'))
}));
const logoEntries = catalogFiles.flatMap(({ data }) => data.entries);
const entries = logoEntries.filter((entry) => !only || only.has(entry.key));
const todo = entries.filter(
	(entry) =>
		force ||
		!existsSync(join(OUT, `${entry.key}.webp`)) ||
		!existsSync(join(COLOR, `${entry.key}.webp`))
);
console.log(`${entries.length} entries, ${todo.length} to process`);

function cachedSource(key) {
	for (const ext of Object.keys(MIME)) {
		const file = join(SOURCE, `${key}.${ext}`);
		if (existsSync(file)) return { file, mime: MIME[ext], fallback: false };
	}
	return null;
}

async function download(entry) {
	const cached = cachedSource(entry.key);
	if (cached) return { key: entry.key, ...cached };
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			const response = await fetch(entry.logo, {
				headers: { 'user-agent': UA },
				signal: AbortSignal.timeout(30_000)
			});
			const type = (response.headers.get('content-type') ?? '').split(';')[0].trim();
			if (!response.ok || !EXT[type]) throw new Error(`HTTP ${response.status} ${type}`);
			const bytes = Buffer.from(await response.arrayBuffer());
			if (bytes.length < 100) throw new Error('empty image');
			const file = join(SOURCE, `${entry.key}.${EXT[type]}`);
			writeFileSync(file, bytes);
			return { key: entry.key, file, mime: type, fallback: false };
		} catch (error) {
			if (attempt === 2) {
				const old = join(ARCHIVE, `${entry.key}.png`);
				if (existsSync(old)) {
					console.error(
						`source failed for ${entry.key}, using the archived 160 px copy: ${String(error.message).slice(0, 80)}`
					);
					return { key: entry.key, file: old, mime: 'image/png', fallback: true };
				}
				console.error(`source failed for ${entry.key}: ${String(error.message).slice(0, 80)}`);
				return { key: entry.key, file: null, mime: null, fallback: false };
			}
			await new Promise((resolve) => setTimeout(resolve, 300 * 2 ** attempt + Math.random() * 250));
		}
	}
	return { key: entry.key, file: null, mime: null, fallback: false };
}

const downloads = new Map();
let nextDownload = 0;
await Promise.all(
	Array.from({ length: 16 }, async () => {
		for (;;) {
			const entry = todo[nextDownload++];
			if (!entry) return;
			downloads.set(entry.key, await download(entry));
		}
	})
);
const missingSource = todo.filter((entry) => !downloads.get(entry.key)?.file);
if (missingSource.length > 0) {
	console.error(`No source or archived copy for ${missingSource.map(({ key }) => key).join(', ')}`);
}
const processable = todo.filter((entry) => downloads.get(entry.key)?.file);

const browser = await chromium.launch({ channel: 'chromium' });
const pages = await Promise.all(
	Array.from({ length: 4 }, async () => {
		const page = await browser.newPage();
		await page.setContent('<body></body>');
		await page.evaluate((value) => {
			window.MASK_MAX = value;
		}, MAX);
		await page.evaluate(() => {
			window.maskLogo = async (base64, type, crop) => {
				const binary = atob(base64);
				const bytes = new Uint8Array(binary.length);
				for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
				const bitmap = await createImageBitmap(new Blob([bytes], { type }));
				const fullW = bitmap.width;
				const fullH = bitmap.height;
				const sx = crop ? Math.round(fullW * crop[0]) : 0;
				const sy = crop ? Math.round(fullH * crop[1]) : 0;
				const w = crop ? Math.round(fullW * (crop[2] - crop[0])) : fullW;
				const h = crop ? Math.round(fullH * (crop[3] - crop[1])) : fullH;
				if (!w || !h) return null;
				const src = document.createElement('canvas');
				src.width = w;
				src.height = h;
				const sctx = src.getContext('2d', { willReadFrequently: true });
				sctx.drawImage(bitmap, sx, sy, w, h, 0, 0, w, h);
				const data = sctx.getImageData(0, 0, w, h).data;

				let transparent = 0;
				for (let i = 3; i < data.length; i += 4) if (data[i] < 200) transparent++;
				const useAlpha = transparent > Math.max(16, w * h * 0.005);
				const mono = new Uint8ClampedArray(w * h);
				const colour = new Uint8ClampedArray(w * h);

				if (useAlpha) {
					for (let i = 0, p = 0; i < data.length; i += 4, p++) {
						mono[p] = data[i + 3];
						colour[p] = data[i + 3];
					}
				} else {
					// Learn the background from the border. The most common bin gives the colour;
					// nearby border colours cover gradients and antialiasing while a glyph that
					// touches an edge stays out of the cluster.
					const border = [];
					const add = (x, y) => {
						const i = (y * w + x) * 4;
						if (data[i + 3] >= 200) border.push([data[i], data[i + 1], data[i + 2]]);
					};
					for (let x = 0; x < w; x++) {
						add(x, 0);
						add(x, h - 1);
					}
					for (let y = 0; y < h; y++) {
						add(0, y);
						add(w - 1, y);
					}
					const hist = new Map();
					for (const [r, g, b] of border) {
						const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
						hist.set(key, (hist.get(key) ?? 0) + 1);
					}
					let bestKey = 0;
					let bestCount = -1;
					for (const [key, count] of hist)
						if (count > bestCount) {
							bestCount = count;
							bestKey = key;
						}
					if (bestCount < border.length * 0.2) {
						// Photographic background: keep the marked parts by their colour instead.
						let marked = 0;
						for (let i = 0, p = 0; i < data.length; i += 4, p++) {
							const chroma =
								Math.max(data[i], data[i + 1], data[i + 2]) -
								Math.min(data[i], data[i + 1], data[i + 2]);
							let a = (chroma - 22) / 60;
							a = a < 0 ? 0 : a > 1 ? 1 : a;
							mono[p] = a * 255;
							colour[p] = a * 255;
							if (a > 0.1) marked++;
						}
						if (marked < w * h * 0.005) {
							// Black-and-white photo: keep the bright parts of a dark photo instead.
							let sumLum = 0;
							for (const [r, g, b] of border) sumLum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
							const dark = sumLum / Math.max(1, border.length) < 0.4;
							for (let i = 0, p = 0; i < data.length; i += 4, p++) {
								const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
								let a = dark ? (lum - 0.55) / 0.35 : (0.45 - lum) / 0.35;
								a = a < 0 ? 0 : a > 1 ? 1 : a;
								mono[p] = a * 255;
								colour[p] = a * 255;
							}
						}
					} else {
						const centre = [
							((bestKey >> 10) & 31) * 8 + 4,
							((bestKey >> 5) & 31) * 8 + 4,
							(bestKey & 31) * 8 + 4
						];
						const near = border.filter(
							([r, g, b]) =>
								Math.max(
									Math.abs(r - centre[0]),
									Math.abs(g - centre[1]),
									Math.abs(b - centre[2])
								) <= 64
						);
						const nearFrac = near.length / Math.max(1, border.length);
						const bounds = [0, 1, 2].map((k) => {
							let lo = 255;
							let hi = 0;
							let sum = 0;
							for (const pixel of near) {
								if (pixel[k] < lo) lo = pixel[k];
								if (pixel[k] > hi) hi = pixel[k];
								sum += pixel[k];
							}
							return {
								lo: nearFrac >= 0.15 ? lo : 0,
								hi: nearFrac >= 0.15 ? hi : 255,
								avg: sum / Math.max(1, near.length)
							};
						});
						const [R, G, B] = bounds;
						const bgLum = (0.299 * R.avg + 0.587 * G.avg + 0.114 * B.avg) / 255;
						const loR = Math.max(0, R.lo - 8);
						const hiR = Math.min(255, R.hi + 8);
						const loG = Math.max(0, G.lo - 8);
						const hiG = Math.min(255, G.hi + 8);
						const loB = Math.max(0, B.lo - 8);
						const hiB = Math.min(255, B.hi + 8);
						const floor = bgLum + 0.03;
						const span = Math.max(0.3, 1 - floor);
						for (let i = 0, p = 0; i < data.length; i += 4, p++) {
							const d =
								Math.max(
									data[i] - hiR,
									loR - data[i],
									data[i + 1] - hiG,
									loG - data[i + 1],
									data[i + 2] - hiB,
									loB - data[i + 2],
									0
								) / 255;
							let edge = (d - 0.07) / 0.28;
							edge = edge < 0 ? 0 : edge > 1 ? 1 : edge;
							colour[p] = edge * 255;
							if (bgLum < 0.25) {
								// Dark ground: keep luminance steps inside coloured marks and text.
								const lum = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255;
								let a = (lum - floor) / span;
								a = a < 0 ? 0 : a > 1 ? 1 : a;
								mono[p] = a * 255;
							} else {
								mono[p] = edge * 255;
							}
						}
					}
				}

				// Faint or grey source marks would fall into the background after downscaling to a
				// small logo slot; stretch the upper quarter of the ink to full opacity.
				const stretch = (values) => {
					const ink = [];
					for (const value of values) if (value > 24) ink.push(value);
					if (ink.length === 0) return;
					ink.sort((a, b) => a - b);
					const level = ink[Math.floor((ink.length - 1) * 0.75)] ?? 255;
					if (level >= 250) return;
					const gain = 255 / level;
					for (let i = 0; i < values.length; i++)
						if (values[i] > 0) values[i] = Math.min(255, Math.round(values[i] * gain));
				};
				stretch(mono);
				stretch(colour);

				// Both variants share one bounding box and size so they can be swapped one for one.
				let minX = w;
				let minY = h;
				let maxX = -1;
				let maxY = -1;
				for (let y = 0; y < h; y++)
					for (let x = 0; x < w; x++) {
						const p = y * w + x;
						if (Math.max(mono[p], colour[p]) > 24) {
							if (x < minX) minX = x;
							if (x > maxX) maxX = x;
							if (y < minY) minY = y;
							if (y > maxY) maxY = y;
						}
					}
				if (maxX < minX) return null;
				const cw = maxX - minX + 1;
				const ch = maxY - minY + 1;

				const monoCanvas = document.createElement('canvas');
				monoCanvas.width = cw;
				monoCanvas.height = ch;
				const mctx = monoCanvas.getContext('2d');
				const monoImage = mctx.createImageData(cw, ch);
				const colourCanvas = document.createElement('canvas');
				colourCanvas.width = cw;
				colourCanvas.height = ch;
				const cctx = colourCanvas.getContext('2d');
				const colourImage = cctx.createImageData(cw, ch);
				for (let y = 0; y < ch; y++)
					for (let x = 0; x < cw; x++) {
						const p = (y + minY) * w + (x + minX);
						const o = (y * cw + x) * 4;
						const source = p * 4;
						monoImage.data[o] = 255;
						monoImage.data[o + 1] = 255;
						monoImage.data[o + 2] = 255;
						monoImage.data[o + 3] = mono[p];
						colourImage.data[o] = data[source];
						colourImage.data[o + 1] = data[source + 1];
						colourImage.data[o + 2] = data[source + 2];
						colourImage.data[o + 3] = colour[p];
					}
				mctx.putImageData(monoImage, 0, 0);
				cctx.putImageData(colourImage, 0, 0);

				const scale = window.MASK_MAX / Math.max(cw, ch);
				const tw = Math.max(1, Math.round(cw * scale));
				const th = Math.max(1, Math.round(ch * scale));
				const finish = (srcCanvas) => {
					const dst = document.createElement('canvas');
					dst.width = tw;
					dst.height = th;
					const dctx = dst.getContext('2d');
					dctx.imageSmoothingEnabled = true;
					dctx.imageSmoothingQuality = 'high';
					dctx.drawImage(srcCanvas, 0, 0, tw, th);
					if (scale > 1.2) {
						// Upscaled small originals: keep edges crisp without losing antialiasing.
						const img = dctx.getImageData(0, 0, tw, th);
						for (let i = 3; i < img.data.length; i += 4) {
							let a = img.data[i] / 255;
							a = (a - 0.18) / 0.5;
							a = a < 0 ? 0 : a > 1 ? 1 : a;
							img.data[i] = Math.round(a * 255);
						}
						dctx.putImageData(img, 0, 0);
					}
					return dst.toDataURL('image/webp', 0.9);
				};
				return { mono: finish(monoCanvas), colour: finish(colourCanvas) };
			};
		});
		return page;
	})
);

let next = 0;
let done = 0;
let failed = 0;
const failedKeys = [];
await Promise.all(
	pages.map(async (page) => {
		for (;;) {
			const entry = processable[next++];
			if (!entry) return;
			const source = downloads.get(entry.key);
			if (!source?.file) continue;
			try {
				const bytes = readFileSync(source.file);
				const result = await page.evaluate(
					([base64, type, crop]) => window.maskLogo(base64, type, crop),
					[bytes.toString('base64'), source.mime, CROPS[entry.key] ?? null]
				);
				if (!result?.mono || !result?.colour) throw new Error('empty mask');
				writeFileSync(
					join(OUT, `${entry.key}.webp`),
					Buffer.from(result.mono.split(',')[1], 'base64')
				);
				writeFileSync(
					join(COLOR, `${entry.key}.webp`),
					Buffer.from(result.colour.split(',')[1], 'base64')
				);
				done++;
				if (done % 100 === 0) console.log(`${done}/${processable.length} processed`);
			} catch (error) {
				failed++;
				failedKeys.push(entry.key);
				console.error(`mask failed for ${entry.key}: ${String(error.message).slice(0, 80)}`);
			}
		}
	})
);
await browser.close();
console.log(
	`processed ${done}, failed ${failed}${failedKeys.length ? ` (${failedKeys.join(', ')})` : ''}`
);

if (only) process.exit(failed ? 1 : 0);

const missing = logoEntries.filter(
	(entry) =>
		!existsSync(join(OUT, `${entry.key}.webp`)) || !existsSync(join(COLOR, `${entry.key}.webp`))
);
if (missing.length > 0) {
	console.error(
		`No output for ${missing.length} entries: ${missing.map(({ key }) => key).join(', ')}`
	);
	process.exit(1);
}

// Rewrite the manifests; static/ previews follow with `pnpm assets:local`.
let updated = 0;
for (const { file, data } of catalogFiles) {
	for (const entry of data.entries) {
		if (!existsSync(join(OUT, `${entry.key}.webp`))) continue;
		entry.path = `/logos/operators/${entry.key}.webp`;
		entry.color = `/logos/color/${entry.key}.webp`;
		updated++;
	}
	writeFileSync(file, `${JSON.stringify(data)}\n`);
}

const siteLogos = JSON.parse(readFileSync('static/data/logos.json', 'utf8'));
for (const value of Object.values(siteLogos)) {
	const slug = value.path
		.split('/')
		.pop()
		.replace(/\.(png|webp)$/, '');
	if (existsSync(join(OUT, `${slug}.webp`))) value.path = `/logos/operators/${slug}.webp`;
}
writeFileSync('static/data/logos.json', `${JSON.stringify(siteLogos)}\n`);

rmSync('static/logos/datacenters', { recursive: true, force: true });
rmSync('static/logos/color', { recursive: true, force: true });
for (const file of readdirSync(OUT)) if (file.endsWith('.png')) rmSync(join(OUT, file));
for (const file of readdirSync(COLOR)) if (file.endsWith('.png')) rmSync(join(COLOR, file));
console.log(`${updated} logos rewritten; copy static previews with pnpm assets:local`);

if (!noUpload) {
	for (const [dir, prefix] of [
		[OUT, 'logos/operators'],
		[COLOR, 'logos/color']
	]) {
		const upload = spawnSync(process.execPath, ['scripts/upload-dc-pages.ts', dir], {
			stdio: 'inherit',
			env: { ...process.env, R2_PREFIX: prefix }
		});
		if (upload.status !== 0) process.exit(upload.status ?? 1);
	}
}
