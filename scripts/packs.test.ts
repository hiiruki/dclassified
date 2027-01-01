import { gunzipSync, gzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import worker from '../workers/dc-pages.js';
import { PACKS, pack, packKey, packOf, unpack } from '../workers/packs.js';

const bytes = (text: string) => new Uint8Array(Buffer.from(text));
const page = (text: string) => new Uint8Array(gzipSync(text));

/** A bucket as the deploy script leaves it. */
function bucket(files: Record<string, Record<string, Uint8Array>>) {
	const objects = new Map<string, Uint8Array<ArrayBuffer>>([['404.html', page('no such page')]]);
	for (const [prefix, entries] of Object.entries(files)) {
		const byPack = Map.groupBy(Object.entries(entries), ([name]) => packOf(name));
		for (let number = 0; number < PACKS; number++) {
			objects.set(packKey(prefix, number), pack(byPack.get(number) ?? []));
		}
	}
	return {
		PAGES: {
			get: async (key: string) => {
				const found = objects.get(key);
				if (!found) return null;
				const response = new Response(found);
				return {
					body: response.body,
					httpEtag: `"${key}"`,
					arrayBuffer: () => response.arrayBuffer()
				};
			}
		}
	};
}

const env = bucket({
	dc: { 'westin-1.html': page('<h1>Westin é</h1>'), 'other-2.html': page('<h1>Other</h1>') },
	city: { 'us/seattle.html': page('<h1>Seattle</h1>') },
	og: { 'westin-1.webp': bytes('RIFF card') }
});
const get = (path: string, init?: RequestInit) =>
	worker.fetch(new Request(`https://example.com${path}`, init), env);

test('a pack gives back each of its files and nothing else', () => {
	const files: [string, Uint8Array][] = [
		['a.html', page('first')],
		['empty.webp', new Uint8Array()],
		['us/b.html', page('second')]
	];
	const { buffer } = pack(files);
	expect(gunzipSync(unpack(buffer, 'a.html') ?? '').toString()).toBe('first');
	expect(gunzipSync(unpack(buffer, 'us/b.html') ?? '').toString()).toBe('second');
	expect(unpack(buffer, 'empty.webp')).toHaveLength(0);
	expect(unpack(buffer, 'c.html')).toBeNull();
	expect(unpack(pack([]).buffer, 'a.html')).toBeNull();
});

test('names spread evenly, so no page has to read a large pack', () => {
	const sizes = Array.from({ length: PACKS }, () => 0);
	for (let id = 1; id <= 29_000; id++) sizes[packOf(`digital-realty-ams${id % 40}-${id}.html`)]!++;
	expect(Math.max(...sizes)).toBeLessThan(70);
	expect(Math.min(...sizes)).toBeGreaterThan(5);
});

test('the Worker serves pages, cities and cards out of their packs', async () => {
	const site = await get('/dc/westin-1');
	expect([site.status, site.headers.get('content-type'), await site.text()]).toEqual([
		200,
		'text/html; charset=utf-8',
		'<h1>Westin é</h1>'
	]);
	expect(await (await get('/city/us/seattle')).text()).toBe('<h1>Seattle</h1>');
	const card = await get('/og/westin-1.webp');
	expect([card.headers.get('content-type'), await card.text()]).toEqual([
		'image/webp',
		'RIFF card'
	]);
	expect(await (await get('/dc/westin-1', { method: 'HEAD' })).text()).toBe('');
});

test('a name that is in no pack gets the 404 page', async () => {
	for (const path of ['/dc/nope-3', '/city/us/nowhere', '/og/nope-3.webp', '/dc/a/b']) {
		const response = await get(path);
		expect([path, response.status, await response.text()]).toEqual([path, 404, 'no such page']);
	}
});
