// Uploads the prerendered site pages to R2, where the Worker in workers/dc-pages.js serves them.
// Cloudflare Pages on the free plan holds 20,000 files, and one page per site outgrows that.
// R2 is free up to a million writes a month, so site pages, city pages and cards go into packs, and
// an object the bucket already holds with the same content is skipped.
// `R2_PREFIX` changes the key prefix (default `dc`); `scripts/directories/photos.mjs` uses `photos`.
import { createHash, createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { PACKED, PACKS, pack, packKey, packOf } from '../workers/packs.js';

const account = process.env.R2_ACCOUNT_ID || process.env.CLOUDFLARE_ACCOUNT_ID || '';
const bucket = process.env.R2_BUCKET || 'dclassified-dc';
const accessKeyId = process.env.R2_ACCESS_KEY_ID || '';
const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
const sessionToken = process.env.R2_SESSION_TOKEN || '';
if (!account || !accessKeyId || !secretAccessKey) {
	throw new Error('Set R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and CLOUDFLARE_ACCOUNT_ID.');
}

const pagesDir = process.argv[2] || 'build/dc';
const prefix = process.env.R2_PREFIX || 'dc';
const extra = process.argv.slice(3);
const isPacked = PACKED.includes(prefix);

interface Item {
	key: string;
	headers: Record<string, string>;
	body: () => Uint8Array;
}

const names = readdirSync(pagesDir, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
	.map((entry) => relative(pagesDir, join(entry.parentPath, entry.name)).split(sep).join('/'))
	.sort();

/** HTML is stored gzipped, in a pack and on its own. */
const content = (file: string): Buffer => {
	const raw = readFileSync(file);
	return file.endsWith('.html') ? gzipSync(raw) : raw;
};

const single = (key: string, file: string): Item => ({
	key,
	headers: file.endsWith('.html')
		? { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' }
		: { 'content-type': 'application/octet-stream' },
	body: () => content(file)
});

const byPack = Map.groupBy(isPacked ? names : [], packOf);
const items = [
	...(isPacked
		? // Empty packs too, so that one that lost its last file does not keep serving it.
			Array.from({ length: PACKS }, (_, number): Item => ({
				key: packKey(prefix, number),
				headers: { 'content-type': 'application/octet-stream' },
				body: () =>
					pack((byPack.get(number) ?? []).map((name) => [name, content(join(pagesDir, name))]))
			}))
		: names.map((name) => single(`${prefix}/${name}`, join(pagesDir, name)))),
	...extra.map((file) => single(relative('build', file).split(sep).join('/'), file))
];

const origin = `https://${account}.r2.cloudflarestorage.com`;
const region = 'auto';
const service = 's3';

function sign(
	method: string,
	path: string,
	query: string,
	headers: Record<string, string>,
	body: Uint8Array
) {
	const now = new Date();
	const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
	const date = amzDate.slice(0, 8);
	const payloadHash = createHash('sha256').update(body).digest('hex');
	const all: Record<string, string> = {
		...headers,
		host: `${account}.r2.cloudflarestorage.com`,
		'x-amz-content-sha256': payloadHash,
		'x-amz-date': amzDate,
		...(sessionToken ? { 'x-amz-security-token': sessionToken } : {})
	};
	const names = Object.keys(all)
		.map((name) => name.toLowerCase())
		.sort();
	const canonicalHeaders = names.map((name) => `${name}:${String(all[name]).trim()}\n`).join('');
	const signedHeaders = names.join(';');
	const canonicalRequest = [method, path, query, canonicalHeaders, signedHeaders, payloadHash].join(
		'\n'
	);
	const scope = `${date}/${region}/${service}/aws4_request`;
	const toSign = [
		'AWS4-HMAC-SHA256',
		amzDate,
		scope,
		createHash('sha256').update(canonicalRequest).digest('hex')
	].join('\n');
	const hmac = (key: Buffer | string, text: string) =>
		createHmac('sha256', key).update(text).digest();
	const signingKey = hmac(
		hmac(hmac(hmac(`AWS4${secretAccessKey}`, date), region), service),
		'aws4_request'
	);
	const signature = createHmac('sha256', signingKey).update(toSign).digest('hex');
	return {
		authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
		headers: all
	};
}

async function send(
	method: 'GET' | 'PUT',
	path: string,
	query = '',
	headersIn: Record<string, string> = {},
	body: Uint8Array<ArrayBuffer> = new Uint8Array()
): Promise<string> {
	for (let attempt = 0; ; attempt++) {
		const { authorization, headers } = sign(method, path, query, headersIn, body);
		const response = await fetch(`${origin}${path}${query && `?${query}`}`, {
			method,
			headers: { ...headers, authorization },
			...(method === 'PUT' ? { body } : {})
		});
		const text = await response.text();
		if (response.ok) return text;
		if (attempt >= 4 || (response.status < 500 && response.status !== 429)) {
			throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 200)}`);
		}
		// R2 occasionally returns 500 InternalError under this fan-out; retry with a fresh signature.
		await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt + Math.random() * 250));
	}
}

/** Key to MD5 of everything under the prefix. R2 gives the MD5 of an object as its ETag. */
async function stored(): Promise<Map<string, string>> {
	const found = new Map<string, string>();
	for (let token = ''; ;) {
		// The signature needs the parameters in this order.
		const query = [
			...(token ? [`continuation-token=${encodeURIComponent(token)}`] : []),
			'list-type=2',
			`prefix=${encodeURIComponent(isPacked ? `packs/${prefix}/` : `${prefix}/`)}`
		].join('&');
		const xml = await send('GET', `/${bucket}`, query);
		for (const [, item = ''] of xml.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
			const key = /<Key>(.*?)<\/Key>/.exec(item)?.[1];
			const md5 = /<ETag>(?:&quot;|")?([0-9a-f]{32})/.exec(item)?.[1];
			if (key && md5) found.set(key, md5);
		}
		token = /<NextContinuationToken>(.*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '';
		if (!token) return found;
	}
}

const before = await stored();

/** Whether the object had to be sent. */
async function put({ key, headers, body }: Item): Promise<boolean> {
	const bytes = new Uint8Array(body());
	if (before.get(key) === createHash('md5').update(bytes).digest('hex')) return false;
	await send(
		'PUT',
		`/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`,
		'',
		headers,
		bytes
	);
	return true;
}

let index = 0;
let sent = 0;
const workers = Array.from({ length: Number(process.env.R2_CONCURRENCY) || 192 }, async () => {
	while (index < items.length) {
		const item = items[index++];
		if (!item || !(await put(item))) continue;
		sent++;
		if (sent % 1000 === 0) console.log(`${sent} uploaded`);
	}
});
await Promise.all(workers);
console.log(
	`${prefix}/: ${names.length} files, ${sent} of ${items.length} objects written to ${bucket}`
);
