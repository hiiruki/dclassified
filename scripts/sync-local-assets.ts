// Copies cleaned logos and cached photos into static/ for local preview, or with `--remote`
// pulls missing files from the deployed Worker (R2). Run: pnpm assets:local [-- --remote]
import {
	copyFileSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';

const ORIGIN = process.env.SITE_URL || 'https://dclassified.hiiruki.moe';
const remote = process.argv.includes('--remote');
const PHOTO_CACHE = 'pipeline/.cache/directories/photos';

function referencedPhotos(): string[] {
	const paths = new Set<string>();
	for (const name of readdirSync('static/data/details')) {
		if (!name.endsWith('.json')) continue;
		const list = JSON.parse(readFileSync(join('static/data/details', name), 'utf8')) as {
			photos?: { value?: string }[];
		}[];
		for (const facility of list) {
			for (const claim of facility.photos ?? []) {
				if (claim.value) paths.add(claim.value);
			}
		}
	}
	return [...paths].sort();
}

rmSync('static/logos', { recursive: true, force: true });
mkdirSync('static/logos/operators', { recursive: true });
const logoMap = JSON.parse(readFileSync('static/data/logos.json', 'utf8')) as Record<
	string,
	{ path: string }
>;
let logos = 0;
for (const { path } of Object.values(logoMap)) {
	const file = join('data/logos/operators', path.split('/').pop() ?? '');
	if (!existsSync(file)) continue;
	copyFileSync(file, join('static', path));
	logos++;
}
console.log(`data/logos/operators -> static/logos: ${logos} referenced logos`);

const photos = referencedPhotos();
rmSync('static/photos', { recursive: true, force: true });
mkdirSync('static/photos', { recursive: true });
let copiedPhotos = 0;
let missingPhotos = 0;
if (existsSync(PHOTO_CACHE)) {
	for (const path of photos) {
		const relative = path.replace(/^\/photos\//, '');
		const source = join(PHOTO_CACHE, relative);
		const target = join('static/photos', relative);
		if (!existsSync(source)) {
			missingPhotos++;
			continue;
		}
		mkdirSync(dirname(target), { recursive: true });
		copyFileSync(source, target);
		copiedPhotos++;
	}
}
console.log(
	`${PHOTO_CACHE} -> static/photos: ${copiedPhotos} referenced photos copied, ${missingPhotos} missing`
);

if (remote) {
	const targets = new Map<string, string>();
	const logos = JSON.parse(readFileSync('data/logos.json', 'utf8')) as {
		entries?: { path?: string }[];
	};
	for (const entry of logos.entries ?? []) {
		if (typeof entry.path === 'string') targets.set(entry.path, `static${entry.path}`);
	}
	for (const path of photos) targets.set(path, `static${path}`);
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
