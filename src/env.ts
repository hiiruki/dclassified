import { defineEnvVars } from '@sveltejs/kit/env';
import * as v from 'valibot';
import { DEFAULT_TILES_URL } from '#lib/map/tiles-url.ts';

export const variables = defineEnvVars({
	TILES_URL: {
		public: true,
		static: true,
		description: 'TileJSON endpoint of an OpenMapTiles-schema vector tileset',
		schema: v.optional(v.pipe(v.string(), v.url()), DEFAULT_TILES_URL)
	}
});
