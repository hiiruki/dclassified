// Collects the company logos published on Baxtel's company pages, skipped when the name is
// already covered by the Datacenters.com catalog, and writes data/logos-baxtel.json.
// Then scripts/directories/logo-masks.mjs turns the originals into the cleaned WebP variants.
// Run: node scripts/directories/baxtel-logos.mjs [--refresh]
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const COMPANIES = 'pipeline/.cache/directories/baxtel-companies.json';
const OUT = 'data/logos-baxtel.json';
const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
const refresh = process.argv.includes('--refresh');

const GENERIC = new Set(
	`building campus center centers centre centres colo colocation data datacenter datacenters
	datacentre datacentres datacentrum dc facility rechenzentrum site the`.split(/\s+/)
);
const LEGAL = new Set(
	`ab ag as aps bv co corp corporation gmbh group inc international kg limited llc llp ltd nv oy plc
	pte pty sa sarl sas spa srl`.split(/\s+/)
);
const wordList = (name) => {
	const tidy = name.replace(/\b([\p{L}])\.(?=[\p{L}]\.)/gu, '$1');
	return (
		tidy
			.normalize('NFKD')
			.replace(/\p{M}/gu, '')
			.toLowerCase()
			.match(/[\p{L}\p{N}]+/gu) ?? []
	);
};
const coreKey = (name) =>
	wordList(name)
		.filter((word) => !GENERIC.has(word) && !LEGAL.has(word))
		.join('');

const companies = JSON.parse(readFileSync(COMPANIES, 'utf8'));
const covered = new Set(
	(JSON.parse(readFileSync('data/logos.json', 'utf8')).entries ?? []).map((entry) =>
		coreKey(entry.name)
	)
);
const existing = new Map(
	(existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')).entries ?? []) : []).map((entry) => [
		entry.key,
		entry
	])
);

const queue = Object.entries(companies)
	.filter(([, name]) => name && !/^(page not found|unknown company)$/i.test(name.trim()))
	.filter(([, name]) => !covered.has(coreKey(name)))
	.filter(([slug]) => refresh || !existing.has(`baxtel-${slug}`));

let cursor = 0;
let done = 0;
let failed = 0;
await Promise.all(
	Array.from({ length: 10 }, async () => {
		for (;;) {
			const item = queue[cursor++];
			if (!item) return;
			const [slug, name] = item;
			let found = null;
			for (let attempt = 0; attempt < 3 && !found; attempt++) {
				try {
					const response = await fetch(`https://baxtel.com/data-centers/${slug}`, {
						headers: { 'user-agent': UA },
						signal: AbortSignal.timeout(30_000)
					});
					if (!response.ok) throw new Error(`HTTP ${response.status}`);
					const html = await response.text();
					const match = html.match(
						/https:\/\/cdn\.baxtel\.com\/data-centers\/[^"'\s<>]*\/logo\/[^"'\s<>]+/
					);
					if (match) found = match[0].replace(/&amp;/g, '&');
				} catch {
					if (attempt === 2) failed++;
					else await new Promise((resolve) => setTimeout(resolve, 400 * 2 ** attempt));
				}
			}
			if (found) {
				existing.set(`baxtel-${slug}`, {
					key: `baxtel-${slug}`,
					name,
					page: `https://baxtel.com/data-centers/${slug}`,
					logo: found,
					path: `/logos/operators/baxtel-${slug}.webp`
				});
			}
			done++;
			if (done % 200 === 0) {
				console.log(`${done}/${queue.length} pages, ${failed} failed, ${save()} logos saved`);
			}
		}
	})
);

const save = () => {
	const entries = [...existing.values()].sort((a, b) =>
		a.key < b.key ? -1 : a.key > b.key ? 1 : 0
	);
	writeFileSync(
		OUT,
		`${JSON.stringify({ source: 'https://baxtel.com/data-centers', accessed: new Date().toISOString().slice(0, 10), entries })}\n`
	);
	return entries.length;
};

const entries = save();
console.log(`${entries} Baxtel logos, ${failed} page failures`);

const result = spawnSync(
	process.execPath,
	[
		'scripts/directories/logo-masks.mjs',
		...process.argv.slice(2).filter((arg) => arg !== '--refresh')
	],
	{ stdio: 'inherit' }
);
process.exit(result.status ?? 1);
