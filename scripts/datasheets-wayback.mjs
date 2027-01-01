// Fills remaining datasheet mirror errors from the public Wayback Machine when the live URL
// is blocked or gone. Uses curl (Safari UA, matching the user's browser) and parallel workers.
import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MANIFEST = 'data/datasheets.json';
const TODAY = new Date().toISOString().slice(0, 10);
const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15';
const CONCURRENCY = 1;
const sha1 = (text) => createHash('sha1').update(text).digest('hex');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
const decodeUrl = (url) => url.replaceAll('&amp;', '&').replaceAll('&#38;', '&');
const slug = (url) => {
	const base = (new URL(url).pathname.split('/').pop() ?? '').replace(/\.pdf$/i, '');
	return (
		base
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 60) || 'datasheet'
	);
};
const CACHE = 'pipeline/.cache/datasheets';
mkdirSync(CACHE, { recursive: true });
const fileFor = (url) => `${CACHE}/${sha1(url).slice(0, 12)}-${slug(url)}.pdf`;
const isPdf = (buffer) => buffer.length > 5 && buffer.subarray(0, 5).equals(Buffer.from('%PDF-'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const pending = manifest.entries.filter((entry) => entry.status === 'error');
const save = () => writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 1)}\n`);

function curl(args, timeout = 40_000) {
	return new Promise((resolve) => {
		execFile('curl', args, { timeout, maxBuffer: 8 * 1024 * 1024 }, (error, stdout) => {
			if (error) resolve({ error: String(error.code ?? error.message), out: '' });
			else resolve({ error: null, out: String(stdout ?? '') });
		});
	});
}

async function curlText(url) {
	const result = await curl(['-sSL', '--max-time', '25', '-A', UA, url], 30_000);
	return result.out;
}

async function curlPdf(url) {
	const folder = mkdtempSync('/tmp/ds-wb-');
	const out = join(folder, 'body');
	try {
		await new Promise((resolve) => {
			execFile(
				'aria2c',
				[
					'--quiet=true',
					'--allow-overwrite=true',
					'--auto-file-renaming=false',
					'--dir=' + folder,
					'--out=body',
					'--max-tries=2',
					'--retry-wait=2',
					'--connect-timeout=20',
					'--timeout=120',
					'--user-agent=' + UA,
					'--max-connection-per-server=8',
					'--split=8',
					'--min-split-size=1M',
					url
				],
				{ timeout: 200_000 },
				() => resolve()
			);
		});
		if (!existsSync(out)) return null;
		const body = readFileSync(out);
		return isPdf(body) ? body : null;
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

async function fromWayback(url) {
	for (let attempt = 0; attempt < 3; attempt++) {
		const text = await curlText(
			`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}&output=json&filter=statuscode:200&filter=mimetype:application/pdf&fl=timestamp,original&limit=5`
		);
		let rows = [];
		try {
			rows = JSON.parse(text)
				.slice(1)
				.map(([timestamp, original]) => ({ timestamp, original }));
		} catch {
			await sleep(3000 * (attempt + 1));
			continue;
		}
		if (!rows.length) return null;
		for (const snapshot of rows.reverse()) {
			const archiveUrl = `https://web.archive.org/web/${snapshot.timestamp}id_/${snapshot.original}`;
			const body = await curlPdf(archiveUrl);
			if (body) return { body, resolvedUrl: archiveUrl };
		}
		await sleep(1500);
	}
	return null;
}

let resolved = 0;
let failed = 0;
let next = 0;
await Promise.all(
	Array.from({ length: CONCURRENCY }, async () => {
		for (;;) {
			const entry = pending[next++];
			if (!entry) return;
			const found = await fromWayback(decodeUrl(entry.url));
			if (found) {
				const file = fileFor(entry.url);
				writeFileSync(file, found.body);
				entry.status = 'downloaded';
				entry.file = `/datasheets/${file.split('/').pop()}`;
				entry.bytes = found.body.length;
				entry.sha256 = sha256(found.body);
				entry.contentType = 'application/pdf';
				entry.accessed = TODAY;
				entry.resolvedUrl = found.resolvedUrl;
				delete entry.error;
				resolved++;
				console.log('ok', entry.url, '->', found.resolvedUrl);
			} else {
				failed++;
				entry.accessed = TODAY;
				console.log('failed', entry.url);
			}
			save();
			await sleep(400);
		}
	})
);
console.log({ pending: pending.length, resolved, failed });
