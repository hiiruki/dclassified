// Retries datasheet errors from data/datasheets.json in Chromium where the host blocks plain
// fetches, and falls back to the public Wayback Machine snapshot for dead URLs.
// Run: node scripts/datasheets-browser.mjs [--only=host]
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const MANIFEST = 'data/datasheets.json';
const OUT = 'pipeline/.cache/datasheets';
mkdirSync(OUT, { recursive: true });
const TODAY = new Date().toISOString().slice(0, 10);
const only = process.argv.find((arg) => arg.startsWith('--only='))?.split('=')[1] ?? '';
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
const fileFor = (url) => `${OUT}/${sha1(url).slice(0, 12)}-${slug(url)}.pdf`;
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'));
const errors = manifest.entries.filter(
	(entry) => entry.status === 'error' && (!only || new URL(entry.url).hostname.includes(only))
);
const groups = new Map();
for (const entry of errors) {
	const host = new URL(entry.url).hostname;
	const list = groups.get(host) ?? [];
	list.push(entry);
	groups.set(host, list);
}
const writeManifest = () => {
	manifest.entries.sort((a, b) => a.url.localeCompare(b.url));
	writeFileSync(MANIFEST, `${JSON.stringify(manifest, null, 1)}\n`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function fromWayback(url) {
	const cdx = `https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(url)}&output=json&filter=statuscode:200&filter=mimetype:application/pdf&fl=timestamp,original&limit=5`;
	let snapshots;
	for (let attempt = 0; attempt < 4; attempt++) {
		const response = await fetch(cdx, { signal: AbortSignal.timeout(30_000) });
		if (response.status === 429) {
			await sleep(8000 * (attempt + 1));
			continue;
		}
		if (!response.ok) return null;
		const rows = await response.json();
		snapshots = rows.slice(1).map(([timestamp, original]) => ({ timestamp, original }));
		break;
	}
	if (!snapshots?.length) return null;
	const snapshot = snapshots.at(-1);
	for (let attempt = 0; attempt < 4; attempt++) {
		const archiveUrl = `https://web.archive.org/web/${snapshot.timestamp}id_/${snapshot.original}`;
		const response = await fetch(archiveUrl, { signal: AbortSignal.timeout(90_000) });
		if (response.status === 429) {
			await sleep(8000 * (attempt + 1));
			continue;
		}
		if (!response.ok) return null;
		const body = Buffer.from(await response.arrayBuffer());
		if (body.length > 5 && body.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
			return { body, resolvedUrl: archiveUrl };
		}
		return null;
	}
	return null;
}

async function fetchInPage(page, url) {
	return await page.evaluate(async (target) => {
		try {
			const response = await fetch(target, { credentials: 'include' });
			const bytes = new Uint8Array(await response.arrayBuffer());
			let binary = '';
			for (let i = 0; i < bytes.length; i += 0x8000) {
				binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
			}
			return {
				status: response.status,
				contentType: response.headers.get('content-type') ?? '',
				finalUrl: response.url,
				length: bytes.length,
				base64: btoa(binary)
			};
		} catch (error) {
			return { error: String(error) };
		}
	}, url);
}

function isPdf(bytes) {
	return bytes.length > 5 && bytes.subarray(0, 5).equals(Buffer.from('%PDF-'));
}

function store(entry, body, resolvedUrl) {
	if (!isPdf(body)) return false;
	const file = fileFor(entry.url);
	writeFileSync(file, body);
	entry.status = 'downloaded';
	entry.file = `/datasheets/${file.split('/').pop()}`;
	entry.bytes = body.length;
	entry.sha256 = sha256(body);
	entry.contentType = 'application/pdf';
	entry.accessed = TODAY;
	if (resolvedUrl) entry.resolvedUrl = resolvedUrl;
	delete entry.error;
	return true;
}

const browser = await chromium.launch({ channel: 'chromium' });
let resolved = 0;
let failed = 0;
for (const [host, entries] of groups) {
	const context = await browser.newContext();
	const page = await context.newPage();
	if (host !== 'vantage-dc.com') {
		await page
			.goto(`https://${host}/`, { waitUntil: 'domcontentloaded', timeout: 45_000 })
			.catch(() => {});
		for (let i = 0; i < 12; i++) {
			const title = await page.title().catch(() => '');
			if (!/just a moment|checking your browser|attention required|verify/i.test(title)) break;
			await page.waitForTimeout(1500);
		}
		await page.waitForTimeout(1000);
	}
	for (const entry of entries) {
		const url = decodeUrl(entry.url);
		let saved = false;
		if (host !== 'vantage-dc.com') {
			const result = await fetchInPage(page, url).catch(() => null);
			if (result?.base64 && result.status === 200) {
				const body = Buffer.from(result.base64, 'base64');
				if (isPdf(body)) {
					saved = store(
						entry,
						body,
						result.finalUrl && result.finalUrl !== url ? result.finalUrl : undefined
					);
				}
			}
		}
		if (!saved) {
			try {
				const archived = await fromWayback(url);
				if (archived) saved = store(entry, archived.body, archived.resolvedUrl);
			} catch {
				// Keep the original error for the next retry.
			}
			await sleep(1200);
		}
		if (saved) resolved++;
		else failed++;
		console.log(`${saved ? 'ok' : 'failed'} ${entry.url}`);
	}
	await context.close();
	writeManifest();
}
await browser.close();
writeManifest();
console.log({ resolved, failed, groups: groups.size });
