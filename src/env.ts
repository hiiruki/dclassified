import { defineEnvVars } from '@sveltejs/kit/env';
import * as v from 'valibot';
import { DEFAULT_TILES_URL } from '#lib/map/tiles-url.ts';

/** Without a slash at the end, so that a path can follow. */
const address = v.pipe(
	v.string(),
	v.url(),
	v.transform((url) => url.replace(/\/+$/, ''))
);
/** The paths of the pages are absolute, so a path in front of them would be lost. */
const origin = v.pipe(
	address,
	v.check((url) => new URL(url).origin === url, 'Must be an origin without a path')
);

export const variables = defineEnvVars({
	TILES_URL: {
		public: true,
		static: true,
		description: 'TileJSON endpoint of an OpenMapTiles-schema vector tileset',
		schema: v.optional(v.pipe(v.string(), v.url()), DEFAULT_TILES_URL)
	},
	SITE_URL: {
		public: true,
		static: true,
		description: 'Public address of the site, for links that have to be absolute',
		schema: v.optional(origin, 'https://dclassified.hiiruki.moe')
	},
	REPO_URL: {
		public: true,
		static: true,
		description: 'GitHub repository, where corrections are reported',
		schema: v.optional(address, 'https://github.com/hiiruki/dclassified')
	}
});
