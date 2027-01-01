// Serves /dc/<slug>, /city/<country>/<city>, /og/<slug>.webp, /photos/... and /logos/... from the
// dclassified-dc R2 bucket. Cloudflare Pages Free holds 20,000 files, and one prerendered page per
// site outgrows that. The first three are stored in packs, see packs.js. Routes:
// dclassified.hiiruki.moe/dc/*, /city/*, /og/*, /photos/*, /logos/*
import { packKey, packOf, unpack } from './packs.js';

const SLUG = /^\/dc\/([a-z0-9-]+)\/?$/;
const CITY = /^\/city\/([a-z]{2})\/([a-z0-9-]+)\/?$/;
const CARD = /^\/og\/([a-z0-9-]+\.webp)$/;
const ASSET =
	/^\/(?:photos|logos|datasheets)\/([a-z0-9][a-z0-9/_-]*\.(jpg|jpeg|png|webp|gif|avif|pdf))$/;
const TYPES = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif',
	pdf: 'application/pdf'
};

const HEADERS = {
	'cache-control': 'public, max-age=0, must-revalidate',
	'referrer-policy': 'strict-origin-when-cross-origin',
	'strict-transport-security': 'max-age=31536000',
	'x-content-type-options': 'nosniff',
	'x-frame-options': 'DENY',
	'x-robots-tag': 'noai, noimageai',
	'content-security-policy': "frame-ancestors 'none'",
	'cross-origin-opener-policy': 'same-origin',
	'permissions-policy':
		'accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), serial=(), usb=()'
};

/**
 * @typedef {{ body: ReadableStream | null, httpEtag: string, arrayBuffer(): Promise<ArrayBuffer> }} Stored
 * @typedef {{ PAGES: { get(key: string): Promise<Stored | null> } }} Env
 */

/**
 * The deploy script stores every HTML file gzipped; Cloudflare's edge compresses again if sent as is.
 * @param {BodyInit | null} gzipped
 */
const html = (gzipped) =>
	new Response(gzipped).body?.pipeThrough(new DecompressionStream('gzip')) ?? null;

/**
 * One file out of its pack, or null.
 * @param {Env} env
 * @param {string} prefix
 * @param {string} name
 */
async function packed(env, prefix, name) {
	const object = await env.PAGES.get(packKey(prefix, packOf(name)));
	const content = object && unpack(await object.arrayBuffer(), name);
	return content && { content, etag: object.httpEtag };
}

/**
 * `/dc/<slug>?map#map=…&lock=…` is the link the map copies. Chat programs never see what follows the
 * `#`, so they read the page of the site, with its card. A browser goes on to the map and takes that
 * part along. Only browsers say that they open a document; any other reader keeps the page.
 * @param {URL} url
 * @param {Headers} headers
 */
const opensMap = (url, headers) =>
	url.searchParams.has('map') &&
	headers.get('sec-fetch-dest') === 'document' &&
	// iMessage draws its previews with WebKit, under this name.
	!/facebookexternalhit/i.test(headers.get('user-agent') ?? '');

/** @param {Env} env */
async function notFound(env) {
	const object = await env.PAGES.get('404.html');
	const headers = { ...HEADERS, 'content-type': 'text/html; charset=utf-8' };
	return new Response(object ? html(object.body) : 'Not found', { status: 404, headers });
}

export default {
	/**
	 * @param {Request} request
	 * @param {Env} env
	 */
	async fetch(request, env) {
		const url = new URL(request.url);
		if (request.method !== 'GET' && request.method !== 'HEAD') {
			return new Response('Method not allowed', { status: 405, headers: HEADERS });
		}
		const asset = ASSET.exec(url.pathname);
		if (asset) {
			const object = await env.PAGES.get(url.pathname.slice(1));
			if (!object) return notFound(env);
			return new Response(request.method === 'HEAD' ? null : object.body, {
				headers: {
					...HEADERS,
					'cache-control':
						url.pathname.startsWith('/logos/') || url.pathname.startsWith('/datasheets/')
							? 'public, max-age=2592000'
							: 'public, max-age=604800',
					'content-type': TYPES[/** @type {keyof typeof TYPES} */ (asset[2])],
					etag: object.httpEtag
				}
			});
		}
		const card = CARD.exec(url.pathname);
		if (card) {
			const file = await packed(env, 'og', card[1] ?? '');
			if (!file) return notFound(env);
			return new Response(request.method === 'HEAD' ? null : file.content, {
				headers: {
					...HEADERS,
					'cache-control': 'public, max-age=2592000',
					'content-type': 'image/webp',
					etag: file.etag
				}
			});
		}
		if (url.pathname.endsWith('/')) {
			const next = new URL(url);
			next.pathname = url.pathname.slice(0, -1);
			if (SLUG.test(next.pathname) || CITY.test(next.pathname))
				return Response.redirect(next.toString(), 308);
		}
		const slug = SLUG.exec(url.pathname);
		const city = CITY.exec(url.pathname);
		if (!slug && !city) return notFound(env);
		if (slug && opensMap(url, request.headers)) {
			return new Response(null, { status: 302, headers: { ...HEADERS, location: '/' } });
		}
		const file = slug
			? await packed(env, 'dc', `${slug[1]}.html`)
			: await packed(env, 'city', `${city?.[1]}/${city?.[2]}.html`);
		if (!file) return notFound(env);
		const headers = new Headers(HEADERS);
		headers.set('etag', file.etag);
		headers.set('content-type', 'text/html; charset=utf-8');
		headers.set('cache-control', HEADERS['cache-control']);
		return new Response(request.method === 'HEAD' ? null : html(file.content), { headers });
	}
};
