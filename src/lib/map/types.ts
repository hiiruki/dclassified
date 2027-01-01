import type { Facility } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import type { Bounds } from '#lib/state/bounds.ts';

/**
 * `starting`: nothing drawn yet
 * `live`: detailed map and sites on screen
 * `no-tiles`: tile provider unreachable; coastlines and sites only
 * `no-sites`: the site index did not load
 * `no-webgl`: no WebGL2, no map
 * `lost`: WebGL context lost, waiting for the browser to restore it
 */
export type MapStatus = 'starting' | 'live' | 'no-tiles' | 'no-sites' | 'no-webgl' | 'lost';

export interface MapQuality {
	/** 0 full, 1 lower pixel ratio, 2 no glow, 3 buildings from closer, 4 no automatic orbit. */
	level: number;
	performance: boolean;
}

export type CoverageMetric = 'capacity' | 'pue' | 'year';

export interface MeasurePoint {
	lon: number;
	lat: number;
}

export interface MeasureResult {
	points: [MeasurePoint, MeasurePoint];
	meters: number;
	/** Degrees clockwise from north, 0 to 360. */
	bearing: number;
}

/** Where the camera is, in the terms of a shared link: with panels open, the place they leave free. */
export interface MapView {
	lat: number;
	lon: number;
	zoom: number;
	/** Degrees from looking straight down */
	pitch: number;
	/** Compass direction the camera looks at, 0 to 360 */
	heading: number;
	/** Sites on this side of the globe and on the screen, of those shown. Null until they loaded. */
	inView: number | null;
}

export interface SiteMapOptions {
	container: HTMLElement;
	/** TileJSON URL */
	tilesUrl: string;
	/** Directory of the glyph PBFs, coastline and other map assets, ending in `/`. */
	assetsUrl: string;
	/** The sites to begin with. `show` changes them. */
	sites: Promise<Site[]>;
	reducedMotion: boolean;
	/** Start in manual performance mode. */
	performance?: boolean;
	onStatus(status: MapStatus): void;
	/**
	 * A marker was chosen by click, tap or Enter. More than one site when a source publishes them
	 * at the same city or country point; the map then goes there by itself.
	 */
	onChoose(sites: Site[]): void;
	/** The second point of a measuring line was chosen. */
	onMeasure?(result: MeasureResult): void;
	/** The map changed its drawing quality. */
	onQuality?(quality: MapQuality): void;
	/** Frames per second while the map is drawing, null when it is idle. */
	onFps?(fps: number | null): void;
	/** The orbit started or stopped, by command or because the visitor took over the camera. */
	onOrbit(orbiting: boolean): void;
	/** The flat map replaced the globe or the other way around, by its control or by the address. */
	onFlat?(flat: boolean): void;
	/** The view changed. At most 10 times a second, for text written straight to the page. */
	onView(view: MapView): void;
}

/** The only handle components get. The MapLibre object never leaves `src/lib/map/`. */
export interface SiteMap {
	zoomIn(): void;
	zoomOut(): void;
	/** Back to the whole globe. */
	world(): void;
	/** Shows the world as a flat map, seen straight from above, instead of as a globe. */
	flat(on: boolean): void;
	/** Draws these sites and no others. A selected site keeps its mark even when it is not among them. */
	show(sites: Site[]): void;
	/** Draws cluster numbers as sites or as the known capacity in MW. */
	weight(byCapacity: boolean): void;
	/** The visible bounds, or null when the map cannot say. */
	viewBounds(): Bounds | null;
	/** Moves the camera to coordinates, at a useful local zoom. */
	goTo(position: { lon: number; lat: number }): void;
	/** Turns manual performance mode on or off. */
	performance(on: boolean): void;
	/**
	 * Goes where all of these sites are in view, as close as their locations are known. From 100 sites
	 * on it leaves out up to 1% that lie far away, if that brings the others clearly closer.
	 */
	frame(sites: Site[]): void;
	/** Shows the visitor's location and moves the camera there. */
	locate(position: { lon: number; lat: number }): void;
	/** Removes the visitor's location mark. The camera stays where it is. */
	clearLocation(): void;
	/** Turns the straight-line measuring tool on or off. */
	measure(on: boolean): void;
	/** Draws a saved measuring line, or clears it with `null`. */
	setMeasure(points: [MeasurePoint, MeasurePoint] | null): void;
	/** Paints the coverage grid for one fact, or clears it with `null`. */
	coverage(metric: CoverageMetric | null): void;
	/** Shows the density of the shown sites as a heatmap. */
	heatmap(on: boolean): void;
	/** Draws published capacity as graduated circles. Sites without a value stay out. */
	capacity(on: boolean): void;
	/** Draws the straight-line ring of the active radius filter, or clears it with `null`. */
	radius(near: { lat: number; lon: number; km: number } | null): void;
	/** Writes the camera to the address right now, also in the middle of an orbit. */
	saveLink(): void;
	/**
	 * Marks one site, in place of the one before. A `building` or `address` is locked: the camera
	 * flies there, the reticle closes and the orbit starts. A `city` or `country` is only marked and
	 * the camera stays as far out as the location is vague.
	 * With `stay` the camera does not move, because a link already restored it.
	 */
	select(site: Site, options?: { stay?: boolean }): void;
	/** Highlights the building of the selected site, once its record has arrived. */
	outline(footprint: Facility['footprint']): void;
	/** Pixels of the container that panels cover. The selected site is centered in what stays free. */
	inset(area: { top: number; right: number; bottom: number; left: number }): void;
	/** Removes every mark of the selection. The camera stays where it is. */
	release(): void;
	/** Starts or stops the orbit around a locked site. Starting returns to the site first. */
	orbit(on: boolean): void;
	destroy(): void;
}
