// Serves /dc/<slug>, /photos/... and /logos/... from the dclassified-dc R2 bucket. Cloudflare Pages
// Free holds 20,000 files, and one prerendered page per site outgrows that. Routes:
// dclassified.hiiruki.moe/dc/*, dclassified.hiiruki.moe/photos/*, dclassified.hiiruki.moe/logos/*
const SLUG = /^\/dc\/([a-z0-9-]+)\/?$/;
const ASSET = /^\/(?:photos|logos)\/([a-z0-9][a-z0-9/_-]*\.(jpg|jpeg|png|webp|gif|avif))$/;
const TYPES = {
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	png: 'image/png',
	webp: 'image/webp',
	gif: 'image/gif',
	avif: 'image/avif'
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

/** The deploy script stores every HTML file gzipped; Cloudflare's edge compresses again if sent as is. */
const html = (object) =>
	object.body
		? object.body.pipeThrough(new DecompressionStream('gzip'))
		: new ReadableStream({ start: (controller) => controller.close() });

async function notFound(env) {
	const object = await env.PAGES.get('404.html');
	const headers = { ...HEADERS, 'content-type': 'text/html; charset=utf-8' };
	return new Response(object ? html(object) : 'Not found', { status: 404, headers });
}

export default {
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
					'cache-control': url.pathname.startsWith('/logos/')
						? 'public, max-age=2592000'
						: 'public, max-age=604800',
					'content-type': TYPES[asset[2]],
					etag: object.httpEtag
				}
			});
		}
		const match = SLUG.exec(url.pathname);
		if (!match) return notFound(env);
		if (url.pathname.endsWith('/')) {
			url.pathname = url.pathname.slice(0, -1);
			return Response.redirect(url.toString(), 308);
		}
		const object = await env.PAGES.get(`dc/${match[1]}.html`);
		if (!object) return notFound(env);
		const headers = new Headers(HEADERS);
		headers.set('etag', object.httpEtag);
		headers.set('content-type', 'text/html; charset=utf-8');
		headers.set('cache-control', HEADERS['cache-control']);
		return new Response(request.method === 'HEAD' ? null : html(object), { headers });
	}
};
