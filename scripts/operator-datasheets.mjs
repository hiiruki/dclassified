import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { inflateRawSync, inflateSync } from 'node:zlib';
import { extractText } from './operator-pages.mjs';

/**
 * Reads operator datasheet PDFs linked from the crawled facility pages and writes the
 * facts they publish to data/operator-datasheets.json. Facts are only written for a
 * facility field that is empty or currently held by a directory snapshot.
 */
const ROOT = new URL('../', import.meta.url);
const DETAILS = new URL('static/data/details/', ROOT);
const OUT = new URL('data/operator-datasheets.json', ROOT);
const CACHE = new URL('pipeline/.cache/operator-datasheets/', ROOT);
const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const TODAY = new Date().toISOString().slice(0, 10);
const FIELDS = [
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'lotSize',
	'certifications'
];
const DIRECTORY_SOURCE =
	/(?:^|\.)(?:datacentermap\.com|datacentreinfo\.com|baxtel\.com|peeringdb\.com|openstreetmap\.org)$/i;

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
};
const force = flag('--force');
const limit = value('--limit') ? Number(value('--limit')) : Infinity;
const concurrency = Math.max(1, Number(value('--workers') ?? 8));

function isDirectoryClaim(claim) {
	try {
		return DIRECTORY_SOURCE.test(new URL(claim.source).hostname);
	} catch {
		return false;
	}
}

function needsField(facility, field) {
	return (facility?.[field] ?? []).every(isDirectoryClaim);
}

function decodePdfString(raw) {
	return raw
		.replace(/\\n/g, '\n')
		.replace(/\\r/g, '\r')
		.replace(/\\t/g, '\t')
		.replace(/\\b/g, '\b')
		.replace(/\\f/g, '\f')
		.replace(/\\([()\\])/g, '$1')
		.replace(/\\([0-7]{1,3})/g, (_, octal) => String.fromCharCode(Number.parseInt(octal, 8)))
		.replace(/\\\r?\n/g, '');
}

function pdfText(buffer) {
	const latin = buffer.toString('latin1');
	if (!latin.startsWith('%PDF')) return '';
	let decoded = '';
	for (const match of latin.matchAll(/stream\r?\n?([\s\S]*?)\r?\n?endstream/g)) {
		const raw = Buffer.from(match[1], 'latin1');
		try {
			decoded += `${inflateSync(raw).toString('latin1')}\n`;
		} catch {
			try {
				decoded += `${inflateRawSync(raw).toString('latin1')}\n`;
			} catch {
				// Streams without a supported text encoding are ignored.
			}
		}
	}
	const pieces = [];
	for (const block of decoded.matchAll(/BT([\s\S]*?)ET/g)) {
		const strings = [];
		for (const literal of block[1].matchAll(/\((?:\\.|[^\\()])*\)/g)) {
			strings.push(decodePdfString(literal[0].slice(1, -1)));
		}
		for (const hex of block[1].matchAll(/<([0-9A-Fa-f]{4,})>\s*Tj/g)) {
			const bytes = [...hex[1].matchAll(/../g)].map((pair) => Number.parseInt(pair[0], 16));
			if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
				let text = '';
				for (let index = 2; index + 1 < bytes.length; index += 2) {
					text += String.fromCharCode((bytes[index] << 8) | bytes[index + 1]);
				}
				strings.push(text);
			}
		}
		if (strings.length > 0) pieces.push(strings.join(' '));
	}
	return pieces.join(' ').replace(/\s+/g, ' ').trim();
}

async function loadFacilitiesByWebsite() {
	const byWebsite = new Map();
	for (const file of (await readdir(DETAILS)).filter((name) => name.endsWith('.json'))) {
		const list = JSON.parse(await readFile(new URL(file, DETAILS), 'utf8'));
		for (const facility of list) {
			if (facility.removed) continue;
			for (const claim of facility.website ?? []) {
				const list = byWebsite.get(claim.value) ?? [];
				list.push(facility);
				byWebsite.set(claim.value, list);
			}
		}
	}
	return byWebsite;
}

async function main() {
	const details = JSON.parse(await readFile('data/operator-details.json', 'utf8'));
	const byWebsite = await loadFacilitiesByWebsite();
	const targets = new Map();
	for (const entry of details) {
		if (!entry.datasheet) continue;
		const facilities = byWebsite.get(entry.website);
		if (!facilities || facilities.length !== 1) continue;
		const facility = facilities[0];
		const fields = FIELDS.filter((field) => needsField(facility, field));
		if (fields.length === 0) continue;
		const existing = targets.get(entry.datasheet);
		if (existing) {
			for (const field of fields) existing.fields.add(field);
		} else {
			targets.set(entry.datasheet, {
				url: entry.datasheet,
				website: entry.website,
				fields: new Set(fields),
				facility
			});
		}
	}
	const list = [...targets.values()].filter((_, index) => index < limit);
	console.log(
		`${list.length} datasheets for ${details.filter((entry) => entry.datasheet).length} linked datasheets`
	);
	if (flag('--dry-run')) return;

	await mkdir(CACHE, { recursive: true });
	const groups = new Map();
	for (const item of list) {
		const host = new URL(item.url).hostname.replace(/^www\./i, '').toLowerCase();
		const group = groups.get(host) ?? [];
		group.push(item);
		groups.set(host, group);
	}

	const entries = [];
	const queue = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
	let nextHost = 0;
	let done = 0;
	let fetched = 0;
	const worker = async () => {
		while (true) {
			const index = nextHost++;
			if (index >= queue.length) return;
			for (const item of queue[index][1]) {
				const url = new URL(item.url);
				url.hash = '';
				const key = createHash('sha1').update(url.toString()).digest('hex');
				const pdfPath = new URL(`${key}.pdf`, CACHE);
				const metaPath = new URL(`${key}.json`, CACHE);
				let meta;
				if (!force && existsSync(metaPath) && existsSync(pdfPath)) {
					meta = JSON.parse(await readFile(metaPath, 'utf8'));
				} else {
					meta = { url: url.toString(), fetched: TODAY, ok: false };
					try {
						const response = await fetch(url, {
							headers: { 'user-agent': UA, accept: 'application/pdf,*/*;q=0.8' },
							redirect: 'follow',
							signal: AbortSignal.timeout(30000)
						});
						meta.status = response.status;
						meta.finalUrl = response.url;
						meta.contentType = response.headers.get('content-type') ?? '';
						if (response.ok) {
							const buffer = Buffer.from(await response.arrayBuffer());
							if (
								buffer.length > 0 &&
								buffer.length <= 40 * 1024 * 1024 &&
								buffer.toString('latin1', 0, 4) === '%PDF'
							) {
								await writeFile(pdfPath, buffer);
								meta.ok = true;
								meta.length = buffer.length;
							}
						}
					} catch (error) {
						meta.error = String(error?.name ?? error).slice(0, 80);
					}
					await writeFile(metaPath, JSON.stringify(meta));
					fetched++;
					if (fetched % 25 === 0) console.log(`fetched ${fetched} PDFs`);
					await new Promise((resolve) => setTimeout(resolve, 150));
				}
				done++;
				if (done % 25 === 0) console.log(`${done}/${list.length} datasheets processed`);
				if (!meta.ok || !existsSync(pdfPath)) continue;
				const text = pdfText(await readFile(pdfPath));
				if (!text) continue;
				const found = extractText(text, [...item.fields]);
				if (Object.keys(found).length === 0) continue;
				entries.push({
					website: item.website,
					source: meta.finalUrl ?? meta.url ?? item.url,
					accessed: meta.fetched ?? TODAY,
					...found
				});
			}
		}
	};
	await Promise.all(Array.from({ length: concurrency }, () => worker()));
	entries.sort((a, b) => a.website.localeCompare(b.website));
	await writeFile(OUT, `${JSON.stringify(entries, null, '\t')}\n`);
	const counts = {};
	for (const entry of entries) {
		for (const field of FIELDS)
			if (entry[field] !== undefined) counts[field] = (counts[field] ?? 0) + 1;
	}
	console.log(
		`${entries.length} datasheets with facts; ` +
			FIELDS.map((field) => `${field}:${counts[field] ?? 0}`).join(', ')
	);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
