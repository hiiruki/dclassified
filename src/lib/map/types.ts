import type { Site } from '#lib/data/sites.ts';

/**
 * `starting`: nothing drawn yet
 * `live`: detailed map and sites on screen
 * `no-tiles`: tile provider unreachable; coastlines and sites only
 * `no-sites`: the site index did not load
 * `no-webgl`: no WebGL2, no map
 * `lost`: WebGL context lost, waiting for the browser to restore it
 */
export type MapStatus = 'starting' | 'live' | 'no-tiles' | 'no-sites' | 'no-webgl' | 'lost';

export interface SiteMapOptions {
	container: HTMLElement;
	/** TileJSON URL */
	tilesUrl: string;
	/** Directory of the glyph PBFs, coastline and other map assets, ending in `/`. */
	assetsUrl: string;
	sites: Promise<Site[]>;
	reducedMotion: boolean;
	onStatus(status: MapStatus): void;
}

/** The only handle components get. The MapLibre object never leaves `src/lib/map/`. */
export interface SiteMap {
	zoomIn(): void;
	zoomOut(): void;
	/** Back to the whole globe. */
	world(): void;
	destroy(): void;
}
