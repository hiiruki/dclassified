// Finds the websites of sites whose domain no longer exists, and writes them to `data/lost-hosts.json`.
// An expired domain is free to register: several have come back as casinos.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Facility } from '../src/lib/data/schema.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DETAILS = `${ROOT}static/data/details`;
const OUTPUT = `${ROOT}data/lost-hosts.json`;
const RESOLVERS = ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve'];
const NXDOMAIN = 3;

const isUnknownTo = async (resolver: string, host: string) => {
	const response = await fetch(`${resolver}?${new URLSearchParams({ name: host, type: 'A' })}`, {
		headers: { Accept: 'application/dns-json' },
		signal: AbortSignal.timeout(20_000)
	});
	if (!response.ok) throw new Error(`${resolver} for ${host}: HTTP ${response.status}`);
	return ((await response.json()) as { Status: number }).Status === NXDOMAIN;
};

/** Gone only when both resolvers say so, with and without `www`. No answer is not a no. */
async function isGone(host: string): Promise<boolean> {
	for (const name of [host, `www.${host}`]) {
		for (const resolver of RESOLVERS) if (!(await isUnknownTo(resolver, name))) return false;
	}
	return true;
}

const lost = JSON.parse(readFileSync(OUTPUT, 'utf8')) as { taken: string[]; gone: string[] };
const hosts = new Set(lost.gone);
for (const file of readdirSync(DETAILS)) {
	const facilities = JSON.parse(readFileSync(`${DETAILS}/${file}`, 'utf8')) as Facility[];
	for (const { website } of facilities) {
		for (const { value } of website) hosts.add(new URL(value).hostname.replace(/^www\./, ''));
	}
}

const queue = [...hosts];
const gone: string[] = [];
let failed = 0;
const worker = async () => {
	for (let host = queue.pop(); host; host = queue.pop()) {
		try {
			if (await isGone(host)) gone.push(host);
		} catch (error) {
			failed++;
			if (lost.gone.includes(host)) gone.push(host);
			console.error(error instanceof Error ? error.message : error);
		}
	}
};
await Promise.all(Array.from({ length: 16 }, worker));

const checked = new Date().toISOString().slice(0, 10);
writeFileSync(
	OUTPUT,
	`${JSON.stringify({ checked, taken: lost.taken, gone: gone.sort() }, null, '\t')}\n`
);
const fresh = gone.filter((host) => !lost.gone.includes(host));
const back = lost.gone.filter((host) => !gone.includes(host));
console.log(`${hosts.size} hosts, ${gone.length} gone, ${failed} without an answer`);
if (fresh.length > 0) console.log(`new: ${fresh.join(', ')}`);
// Someone registered it again. Look at the page: it belongs to `taken` unless the operator is back.
if (back.length > 0) console.log(`exist again, look at each: ${back.join(', ')}`);
