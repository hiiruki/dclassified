// Copies cached logos and photos into static/ for local preview, or with `--remote` pulls missing
// files from the deployed Worker (R2). Run: pnpm assets:local [-- --remote]
import {
	cpSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { photoPath } from '../pipeline/photos.ts';

const ORIGIN = process.env.SITE_URL || 'https://dclassified.hiiruki.moe';
const remote = process.argv.includes('--remote');
const pairs = [
	['pipeline/.cache/directories/logos', 'static/logos'],
	['pipeline/.cache/directories/photos', 'static/photos']
] as const;

for (const [from, to] of pairs) {
	if (!existsSync(from)) {
		console.error(`Missing ${from}. Run the directory scripts first.`);
		continue;
	}
	mkdirSync(to, { recursive: true });
	cpSync(from, to, { recursive: true });
	const files = readdirSync(to, { recursive: true, withFileTypes: true }).filter((entry) =>
		entry.isFile()
	).length;
	console.log(`${from} -> ${to}: ${files} files`);
}

if (remote) {
	const targets = new Map<string, string>();
	const logos = JSON.parse(readFileSync('data/logos.json', 'utf8')) as {
		entries?: { path?: string }[];
	};
	for (const entry of logos.entries ?? []) {
		if (typeof entry.path === 'string') targets.set(entry.path, `static${entry.path}`);
	}
	for (const name of readdirSync('data/directories')) {
		if (!name.endsWith('.json')) continue;
		const file = JSON.parse(readFileSync(join('data/directories', name), 'utf8')) as {
			entries?: { key?: string; photos?: string[] }[];
		};
		for (const entry of file.entries ?? []) {
			if (!entry.key) continue;
			for (const source of entry.photos ?? []) {
				const path = photoPath(source, entry.key);
				if (path) targets.set(path, `static${path}`);
			}
		}
	}
	let fetched = 0;
	let failed = 0;
	for (const [path, file] of targets) {
		if (existsSync(file) && statSync(file).size > 0) continue;
		try {
			const response = await fetch(`${ORIGIN}${path}`, { signal: AbortSignal.timeout(30_000) });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			mkdirSync(dirname(file), { recursive: true });
			writeFileSync(file, Buffer.from(await response.arrayBuffer()));
			fetched++;
		} catch (error) {
			failed++;
			console.error(`failed ${path}: ${String(error)}`);
		}
	}
	console.log(`remote ${ORIGIN}: fetched ${fetched}, failed ${failed}`);
}
console.log('Local preview assets are ready.');
