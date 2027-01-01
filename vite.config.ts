import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { type Connect, loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { DEFAULT_TILES_URL } from './src/lib/map/tiles-url.ts';
import worker from './workers/dc-pages.js';

/** Copied links to a site reach the map through a redirect of the Worker, so it answers here too. */
function mapLinks(): Plugin {
	const answer: Connect.NextHandleFunction = async (request, response, next) => {
		if (!request.url?.startsWith('/dc/')) return next();
		const { status, headers } = await worker.fetch(
			new Request(new URL(request.url, 'http://localhost'), {
				headers: {
					'sec-fetch-dest': String(request.headers['sec-fetch-dest']),
					'user-agent': request.headers['user-agent'] ?? ''
				}
			}),
			// The pages themselves come from the build.
			{ PAGES: { get: async () => null } }
		);
		const location = headers.get('location');
		if (!location) return next();
		response.writeHead(status, { location }).end();
	};
	return {
		name: 'map-links',
		configureServer: ({ middlewares }) => void middlewares.use(answer),
		configurePreviewServer: ({ middlewares }) => void middlewares.use(answer)
	};
}

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '');
	const tilesOrigin = new URL(env.TILES_URL || DEFAULT_TILES_URL)
		.origin as `https://${string}.${string}`;

	return {
		plugins: [
			mapLinks(),
			sveltekit({
				compilerOptions: { runes: true },
				// Small component styles are cheaper in the document than in blocking requests.
				inlineStyleThreshold: 12_000,
				// Without a 404.html Cloudflare Pages answers every missing file with the home page and status 200.
				adapter: adapter({ fallback: '404.html' }),
				prerender: {
					handleMissingId: ({ id, message }) => {
						// `#lock=…` and `#operator=…` are state for the map and the list, not places on them.
						if (!id.includes('=')) throw new Error(message);
					},
					// Photographs, logos and datasheets are served from R2 by the Worker, not from files in this build.
					handleHttpError: ({ path, message }) => {
						if (
							!path.startsWith('/photos/') &&
							!path.startsWith('/logos/') &&
							!path.startsWith('/datasheets/')
						) {
							throw new Error(message);
						}
					}
				},
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['none'],
						'script-src': ['self'],
						'style-src': ['self'],
						// The one inline style SvelteKit writes itself, on its route announcer.
						'style-src-attr': [
							'unsafe-hashes',
							'sha256-S8qMpvofolR8Mpjy4kQvEm7m1q8clzU4dfDH0AmvZjo='
						],
						'img-src': ['self', 'data:', 'blob:'],
						'font-src': ['self', 'data:'],
						'connect-src': ['self', tilesOrigin],
						'worker-src': ['self', 'blob:'],
						'manifest-src': ['self'],
						'base-uri': ['none'],
						'form-action': ['none']
					}
				}
			})
		],
		build: {
			assetsInlineLimit(filePath) {
				// The two faces that can change text wrapping wait for no network request.
				if (/(?:b612-latin-400|sometype-mono-latin-700)-normal\.woff2$/.test(filePath)) {
					return true;
				}
				return undefined;
			}
		},
		test: {
			// Vitest blanks CSS imports by default; the map reads its colors from this file.
			css: { include: [/tokens\.css/] },
			include: ['src/**/*.test.ts', 'pipeline/**/*.test.ts', 'scripts/**/*.test.ts']
		}
	};
});
