// Downloads the photos that the directory snapshots name and uploads them to R2, under /photos/...
// The Worker in workers/dc-pages.js serves them from there. Run by hand, with R2 credentials:
// node scripts/directories/photos.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { operatorPhotoPath, photoPath } from '../../pipeline/photos.ts';

const CACHE = 'pipeline/.cache/directories/photos';
const noUpload = process.argv.includes('--no-upload');
const CONCURRENCY = Number(process.env.PHOTO_CONCURRENCY) || 16;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jobs = new Map();
for (const name of readdirSync('data/directories').sort()) {
	if (!name.endsWith('.json')) continue;
	const file = JSON.parse(readFileSync(`data/directories/${name}`, 'utf8'));
	for (const entry of file.entries) {
		for (const source of entry.photos ?? []) {
			const target = photoPath(source, entry.key);
			if (target)
				jobs.set(target, { source, file: join(CACHE, target.replace(/^\/photos\//, '')) });
		}
	}
}
if (existsSync('data/operator-details.json')) {
	const details = JSON.parse(readFileSync('data/operator-details.json', 'utf8'));
	for (const entry of details) {
		for (const [index, source] of (entry.photos ?? []).entries()) {
			const target = operatorPhotoPath(source, entry.website, index);
			if (target)
				jobs.set(target, { source, file: join(CACHE, target.replace(/^\/photos\//, '')) });
		}
	}
}
const list = [...jobs.values()];
const failedSources = new Set();
let downloaded = 0;
let cached = 0;
let failed = 0;
let i = 0;
await Promise.all(
	Array.from({ length: CONCURRENCY }, async () => {
		while (i < list.length) {
			const { source, file } = list[i++];
			if (existsSync(file) && statSync(file).size > 0) {
				cached++;
				continue;
			}
			let ok = false;
			for (let attempt = 0; attempt < 3 && !ok; attempt++) {
				try {
					const res = await fetch(source, {
						headers: {
							'user-agent':
								'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
						},
						signal: AbortSignal.timeout(30000)
					});
					if (!res.ok) throw new Error(`HTTP ${res.status}`);
					const body = Buffer.from(await res.arrayBuffer());
					if (body.length === 0) throw new Error('empty');
					mkdirSync(dirname(file), { recursive: true });
					writeFileSync(file, body);
					downloaded++;
					ok = true;
				} catch (error) {
					if (attempt === 2) {
						failed++;
						failedSources.add(source);
						console.error('failed', source, String(error.message).slice(0, 80));
					} else await sleep(500 + attempt * 1000);
				}
			}
		}
	})
);
console.log('photos', list.length, 'downloaded', downloaded, 'cached', cached, 'failed', failed);
// A photo that cannot be taken is dropped from its snapshot, so no page points at a missing file.
if (failedSources.size > 0) {
	for (const name of readdirSync('data/directories').sort()) {
		if (!name.endsWith('.json')) continue;
		const path = `data/directories/${name}`;
		const file = JSON.parse(readFileSync(path, 'utf8'));
		let changed = false;
		for (const entry of file.entries) {
			if (!entry.photos) continue;
			const kept = entry.photos.filter((source) => !failedSources.has(source));
			if (kept.length !== entry.photos.length) {
				changed = true;
				if (kept.length === 0) delete entry.photos;
				else entry.photos = kept;
			}
		}
		if (changed) writeFileSync(path, `${JSON.stringify(file)}\n`);
	}
}
if (noUpload) {
	console.log('Skipping the R2 upload (--no-upload).');
	process.exit(0);
}
const upload = spawnSync(process.execPath, ['scripts/upload-dc-pages.ts', CACHE], {
	stdio: 'inherit',
	env: { ...process.env, R2_PREFIX: 'photos' }
});
process.exit(upload.status ?? 1);
