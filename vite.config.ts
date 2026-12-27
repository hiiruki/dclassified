import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { DEFAULT_TILES_URL } from './src/lib/map/tiles-url.ts';

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), '');
	const tilesOrigin = new URL(env.TILES_URL || DEFAULT_TILES_URL)
		.origin as `https://${string}.${string}`;

	return {
		plugins: [
			sveltekit({
				compilerOptions: { runes: true },
				adapter: adapter(),
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['none'],
						'script-src': ['self'],
						'style-src': ['self'],
						'img-src': ['self', 'data:', 'blob:'],
						'font-src': ['self'],
						'connect-src': ['self', tilesOrigin],
						'worker-src': ['self', 'blob:'],
						'manifest-src': ['self'],
						'base-uri': ['none'],
						'form-action': ['none']
					}
				}
			})
		],
		test: {
			include: ['src/**/*.test.ts', 'pipeline/**/*.test.ts', 'scripts/**/*.test.ts']
		}
	};
});
