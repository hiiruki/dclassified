// Uploads the prerendered site pages to R2, where the Worker in workers/dc-pages.js serves them.
// Cloudflare Pages on the free plan holds 20,000 files, and one page per site outgrows that.
// `R2_PREFIX` changes the key prefix (default `dc`); `scripts/directories/photos.mjs` uses `photos`.
import { createHash, createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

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
const files: { key: string; file: string }[] = readdirSync(pagesDir, {
	recursive: true,
	withFileTypes: true
})
	.filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
	.map((entry) => {
		const file = join(entry.parentPath, entry.name);
		return { key: `${prefix}/${relative(pagesDir, file).split(sep).join('/')}`, file };
	});
for (const file of extra) files.push({ key: relative('build', file).split(sep).join('/'), file });

const origin = `https://${account}.r2.cloudflarestorage.com`;
const region = 'auto';
const service = 's3';

function sign(
	method: string,
	path: string,
	query: string,
	headers: Record<string, string>,
	body: Buffer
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

async function put({ key, file }: { key: string; file: string }) {
	const raw = readFileSync(file);
	const gzipped = key.endsWith('.html');
	const body = gzipped ? gzipSync(raw) : raw;
	const path = `/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
	const headersIn: Record<string, string> = gzipped
		? { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip' }
		: { 'content-type': 'application/octet-stream' };
	for (let attempt = 0; ; attempt++) {
		const { authorization, headers } = sign('PUT', path, '', headersIn, body);
		const response = await fetch(`${origin}${path}`, {
			method: 'PUT',
			headers: { ...headers, authorization },
			body
		});
		if (response.ok) return;
		const detail = (await response.text()).slice(0, 200);
		if (attempt >= 4 || (response.status < 500 && response.status !== 429)) {
			throw new Error(`${key}: ${response.status} ${detail}`);
		}
		// R2 occasionally returns 500 InternalError under this fan-out; retry with a fresh signature.
		await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt + Math.random() * 250));
	}
}

let index = 0;
let done = 0;
const workers = Array.from({ length: Number(process.env.R2_CONCURRENCY) || 192 }, async () => {
	while (index < files.length) {
		const file = files[index++];
		if (file) await put(file);
		done++;
		if (done % 1000 === 0) console.log(`${done}/${files.length} uploaded`);
	}
});
await Promise.all(workers);
console.log(`Uploaded ${files.length} files to ${bucket}`);
