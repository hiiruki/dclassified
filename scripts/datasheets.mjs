// Mirrors datasheet PDFs linked from the active dataset into data/datasheets/ and writes
// data/datasheets.json. Only responses that really are PDFs are stored. Run: node scripts/datasheets.mjs
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { join } from 'node:path';

const DETAILS = 'static/data/details';
const OUT = 'pipeline/.cache/datasheets';
const MANIFEST = 'data/datasheets.json';
const TODAY = new Date().toISOString().slice(0, 10);
const CONCURRENCY = Number(process.env.DATASHEET_CONCURRENCY) || 8;
const RETRY_ERRORS = process.argv.includes('--retry-errors');
const MAX_BYTES = 50 * 1024 * 1024;
const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const decodeUrl = (url) => url.replaceAll('&amp;', '&').replaceAll('&#38;', '&');
const shouldFetch = (url) =>
	/\.pdf(?:[?#]|$)/i.test(url) ||
	/(?:factsheet|facts?heet|datasheet|data-sheet|brochure|pdf|document|download)/i.test(url);
const sha1 = (text) => createHash('sha1').update(text).digest('hex');
const sha256 = (buffer) => createHash('sha256').update(buffer).digest('hex');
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

mkdirSync(OUT, { recursive: true });
const urls = new Set();
for (const file of readdirSync(DETAILS)) {
	if (!file.endsWith('.json')) continue;
	for (const facility of JSON.parse(readFileSync(join(DETAILS, file), 'utf8'))) {
		if (facility.removed) continue;
		for (const claim of facility.datasheet ?? []) {
			try {
				if (/^https?:\/\//i.test(new URL(claim.value).href)) urls.add(claim.value);
			} catch {
				// Invalid URLs are rejected by the schema check elsewhere.
			}
		}
	}
}

const entries = new Map();
let pending = [...urls].sort();
if (RETRY_ERRORS && existsSync(MANIFEST)) {
	const previous = JSON.parse(readFileSync(MANIFEST, 'utf8'));
	for (const entry of previous.entries ?? []) entries.set(entry.url, entry);
	pending = [...entries.values()]
		.filter((entry) => entry.status === 'error')
		.map((entry) => entry.url);
	pending.sort();
}
let done = 0;
let downloaded = 0;

function curlFetch(url) {
	const folder = mkdtempSync('/tmp/ds-');
	const out = join(folder, 'body');
	try {
		const meta = execFileSync(
			'curl',
			[
				'-sSL',
				'--max-time',
				'80',
				'-A',
				UA,
				'-H',
				'Accept: application/pdf,application/octet-stream;q=0.9,*/*;q=0.1',
				'-o',
				out,
				'-w',
				'%{http_code}\n%{content_type}\n%{url_effective}',
				decodeUrl(url)
			],
			{ encoding: 'utf8', timeout: 90_000 }
		);
		const [code, contentType, finalUrl] = meta.split('\n');
		const body = existsSync(out) ? readFileSync(out) : Buffer.alloc(0);
		return { status: Number(code), contentType, finalUrl, body };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

async function one(url) {
	const hash = sha1(url);
	const name = `${hash.slice(0, 12)}-${slug(url)}.pdf`;
	const file = `${OUT}/${name}`;
	const manifestFile = `/datasheets/${name}`;
	const entry = { url, status: 'error', accessed: TODAY };
	if (!shouldFetch(url)) {
		entries.set(url, { ...entry, status: 'skipped', error: 'not a direct PDF link' });
		return;
	}
	if (existsSync(file)) {
		const existing = readFileSync(file);
		if (existing.length > 5 && existing.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
			entries.set(url, {
				...entry,
				status: 'downloaded',
				file: manifestFile,
				bytes: existing.length,
				sha256: sha256(existing),
				contentType: 'application/pdf'
			});
			downloaded++;
			return;
		}
	}
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			let response;
			try {
				response = await fetch(decodeUrl(url), {
					headers: {
						'user-agent': UA,
						accept: 'application/pdf,application/octet-stream;q=0.9,*/*;q=0.1'
					},
					redirect: 'follow',
					signal: AbortSignal.timeout(45_000)
				});
			} catch (error) {
				// Some TLS/DNS setups reject Node fetch while a normal curl request works.
				const fallback = curlFetch(url);
				if (
					fallback.body.length > 0 &&
					fallback.body.subarray(0, 5).equals(Buffer.from('%PDF-')) &&
					fallback.body.length <= MAX_BYTES
				) {
					writeFileSync(file, fallback.body);
					entries.set(url, {
						...entry,
						status: 'downloaded',
						file: manifestFile,
						bytes: fallback.body.length,
						sha256: sha256(fallback.body),
						contentType: 'application/pdf'
					});
					downloaded++;
					return;
				}
				throw error;
			}
			const contentType = (response.headers.get('content-type') ?? '')
				.split(';')[0]
				.trim()
				.toLowerCase();
			if (!response.ok) {
				if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
					await new Promise((resolve) => setTimeout(resolve, 800));
					continue;
				}
				entries.set(url, { ...entry, status: 'error', error: `HTTP ${response.status}` });
				return;
			}
			const length = Number(response.headers.get('content-length') ?? 0);
			if (length > MAX_BYTES) {
				entries.set(url, { ...entry, status: 'skipped', error: `too large (${length} bytes)` });
				return;
			}
			const body = Buffer.from(await response.arrayBuffer());
			if (body.length === 0 || !body.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
				entries.set(url, {
					...entry,
					status: 'not-pdf',
					contentType: contentType || undefined
				});
				return;
			}
			if (body.length > MAX_BYTES) {
				entries.set(url, { ...entry, status: 'skipped', error: 'too large' });
				return;
			}
			writeFileSync(file, body);
			entries.set(url, {
				...entry,
				status: 'downloaded',
				file: manifestFile,
				bytes: body.length,
				sha256: sha256(body),
				contentType: 'application/pdf'
			});
			downloaded++;
			return;
		} catch (error) {
			if (attempt === 0) {
				await new Promise((resolve) => setTimeout(resolve, 600));
				continue;
			}
			entries.set(url, {
				...entry,
				status: 'error',
				error: String(error?.name ?? error).slice(0, 80)
			});
		}
	}
}

function save() {
	const list = [...entries.values()].sort((a, b) => a.url.localeCompare(b.url));
	writeFileSync(MANIFEST, `${JSON.stringify({ generated: TODAY, entries: list }, null, 1)}\n`);
}

let index = 0;
await Promise.all(
	Array.from({ length: CONCURRENCY }, async () => {
		for (;;) {
			const url = pending[index++];
			if (!url) return;
			await one(url);
			done++;
			if (done % 25 === 0) {
				save();
				console.log(`${done}/${pending.length}: ${downloaded} PDFs`);
			}
		}
	})
);
save();
const counts = {};
for (const entry of entries.values()) counts[entry.status] = (counts[entry.status] ?? 0) + 1;
console.log(`${pending.length} datasheet URLs`, counts);
