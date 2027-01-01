import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';
import type { Point } from 'geojson';
import {
	type ErrorEvent,
	type GeoJSONSource,
	Map as MapLibreMap,
	type PointLike,
	setWorkerUrl,
	type Tile,
	type VectorTileSource
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Site } from '#lib/data/sites.ts';
import type { Near } from '#lib/state/filter.ts';
import { measureLabel, measureResult } from '#lib/state/measure.ts';
import { clusterZoom, countInView, directions, MAX_PITCH, nearestLng } from './camera.ts';
import { CAPACITY_SOURCE, capacityData, capacityLayers, capacitySource } from './capacity.ts';
import { COVERAGE_SOURCE, coverageData, coverageLayers, coverageSource } from './coverage.ts';
import { frameView } from './frame.ts';
import { HEATMAP_SOURCE, heatmapData, heatmapLayers, heatmapSource } from './heatmap.ts';
import { linkedCamera, linkedFlat } from './link.ts';
import { LOCATION_SOURCE, locationData, locationLayers, locationSource } from './location.ts';
import {
	createLock,
	LOCK_EXTRUSION_LAYERS,
	lockLabelLayers,
	lockLayers,
	lockSource
} from './lock.ts';
import {
	CLUSTER_LAYER,
	clusterLabel,
	drawMarker,
	MARKER_LAYER,
	type Markers,
	SITES_SOURCE,
	siteLayers,
	siteMarkers,
	sitesSource
} from './markers.ts';
import { createMotion } from './motion.ts';
import { createFrameGovernor, isSoftwareRenderer, MAX_QUALITY } from './quality.ts';
import { RADIUS_SOURCE, radiusData, radiusLayers, radiusSource } from './radius.ts';
import {
	RELATION_LINE_LAYER,
	RELATION_POINT_LAYER,
	RELATIONS_SOURCE,
	relationData,
	relationLayers,
	relationsSource
} from './relations.ts';
import { createReport } from './report.ts';
import { MEASURE_SOURCE, measureLayers, measureSource, rulerData } from './ruler.ts';
import {
	buildStyle,
	COASTLINE_LAYER,
	COUNTRY_LAYER,
	countryFilter,
	GLOW_LAYERS,
	PLAN_LAYERS
} from './style.ts';
import type { CoverageMetric, MapStatus, MeasurePoint, SiteMap, SiteMapOptions } from './types.ts';

setWorkerUrl(workerUrl);

/** Europe and the Americas, where most known sites are, on one side of the globe. */
const WORLD_CENTER: [number, number] = [-30, 30];
/** Half of a 44px touch target. */
const TOUCH_REACH = 22;
const MOUSE_REACH = 4;
/** Of a single site up close */
const MARKER_RADIUS = 10;

/** Tiles that fail in a row before the provider counts as down. */
const TILE_FAILURES = 3;
const TILE_TIMEOUT = 12_000;
const TILE_RETRY = 15_000;
/** How often one tile is asked for again while the provider answers others. */
const TILE_RETRIES = 4;

/** The closest zoom used when the visitor asks for their own location. */
const LOCATION_ZOOM = 15;

/** Whether the address says where the camera is. */
export const hasLinkedCamera = (hash?: string): boolean => linkedCamera(hash) !== null;

export function createSiteMap(options: SiteMapOptions): SiteMap {
	const { container, tilesUrl, reducedMotion } = options;
	const initialFlat = linkedFlat();
	let flat = initialFlat;
	let applyFlat = (_on: boolean) => {};
	const style = buildStyle(options);
	if (flat) style.projection = { type: 'mercator' };
	const tileSources = Object.keys(style.sources).filter(
		(id) => style.sources[id]?.type === 'vector'
	);
	const coastline = style.layers.find((layer) => layer.id === COASTLINE_LAYER);
	style.sources[SITES_SOURCE] = sitesSource;
	style.sources.lock = lockSource;
	style.sources[RELATIONS_SOURCE] = relationsSource;
	style.sources[LOCATION_SOURCE] = locationSource;
	style.sources[COVERAGE_SOURCE] = coverageSource;
	style.sources[CAPACITY_SOURCE] = capacitySource;
	style.sources[RADIUS_SOURCE] = radiusSource;
	style.sources[MEASURE_SOURCE] = measureSource;
	style.sources[HEATMAP_SOURCE] = heatmapSource;
	const buildings = style.layers.findIndex(({ type }) => type === 'fill-extrusion');
	style.layers.splice(buildings, 0, ...heatmapLayers, ...coverageLayers, ...lockLayers);
	style.layers.push(
		...radiusLayers,
		...capacityLayers,
		...relationLayers,
		...siteLayers,
		...lockLabelLayers,
		...measureLayers,
		...locationLayers
	);

	let destroyed = false;
	container.dataset.location = 'false';
	container.dataset.heatmap = 'false';
	container.dataset.capacity = 'false';
	container.dataset.flat = initialFlat ? 'true' : 'false';
	let status: MapStatus | null = null;
	const report = (next: MapStatus) => {
		if (next === status) return;
		status = next;
		container.dataset.status = next;
		options.onStatus(next);
	};

	const motion = createMotion(container, reducedMotion, initialFlat, (on) => applyFlat(on));
	const linked = linkedCamera();
	let map: MapLibreMap;
	try {
		map = new MapLibreMap({
			container,
			style,
			center: linked?.center ?? WORLD_CENTER,
			zoom: linked?.zoom ?? motion.wholeWorld(WORLD_CENTER[1]),
			bearing: initialFlat ? 0 : (linked?.bearing ?? 0),
			pitch: initialFlat ? 0 : (linked?.pitch ?? 0),
			maxPitch: MAX_PITCH,
			// Clusters that change with a filter fade in anew. At the default of 300 ms that is a blink.
			fadeDuration: 100,
			attributionControl: false,
			renderWorldCopies: initialFlat,
			pixelRatio: Math.min(devicePixelRatio, 2),
			reduceMotion: reducedMotion,
			locale: { 'Map.Title': 'World map of data centers' },
			transformCameraUpdate: motion.transform
		});
	} catch {
		report('no-webgl');
		const nothing = () => {};
		return {
			zoomIn: nothing,
			zoomOut: nothing,
			world: nothing,
			flat: nothing,
			show: nothing,
			weight: nothing,
			viewBounds: () => null,
			goTo: nothing,
			performance: nothing,
			frame: nothing,
			locate: nothing,
			clearLocation: nothing,
			measure: nothing,
			setMeasure: nothing,
			coverage: nothing,
			heatmap: nothing,
			capacity: nothing,
			radius: nothing,
			saveLink: nothing,
			select: nothing,
			outline: nothing,
			inset: nothing,
			release: nothing,
			orbit: nothing,
			destroy: nothing
		};
	}

	// --- Camera -------------------------------------------------------------------------------

	motion.attach(map);
	let data: Markers | null = null;

	function world() {
		motion.fly({
			center: [map.getCenter().lng, WORLD_CENTER[1]],
			zoom: motion.wholeWorld(WORLD_CENTER[1]),
			bearing: 0,
			// The automatic pitch follows the zoom by itself.
			...(motion.isTilted() ? { pitch: 0 } : {})
		});
	}

	const lock = createLock(map, motion, options, (site) => data?.at(site)?.properties);
	map.on('resize', lock.refit);

	function applyFlatStyle() {
		// Before the style is there it cannot be changed. Its `style.load` comes back here.
		if (!map.getLayer(COUNTRY_LAYER)) return;
		map.setProjection({ type: flat ? 'mercator' : 'globe' });
		map.setFilter(COUNTRY_LAYER, countryFilter(flat));
		for (const id of PLAN_LAYERS) {
			if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', flat ? 'visible' : 'none');
		}
		for (const id of ['building', 'building-edge', 'lock-orbit', ...LOCK_EXTRUSION_LAYERS]) {
			if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', flat ? 'none' : 'visible');
		}
	}

	applyFlat = (on: boolean) => {
		flat = on;
		container.dataset.flat = on ? 'true' : 'false';
		// First, or a flat map without copies would have to zoom in until it fills the screen.
		if (on) map.setRenderWorldCopies(true);
		applyFlatStyle();
		if (!on) map.setRenderWorldCopies(false);
		if (on) {
			map.dragRotate.disable();
			map.touchPitch.disable();
			map.touchZoomRotate.disableRotation();
			map.keyboard.disableRotation();
		} else {
			map.dragRotate.enable();
			map.touchPitch.enable();
			map.touchZoomRotate.enableRotation();
			map.keyboard.enableRotation();
		}
		lock.setFlat(on);
		options.onFlat?.(on);
	};
	applyFlat(initialFlat);

	// --- Quality ------------------------------------------------------------------------------

	let manualPerformance = options.performance ?? false;
	let autoLevel = 0;
	const context = map.getCanvas().getContext('webgl2');
	const software = context ? isSoftwareRenderer(context as WebGL2RenderingContext) : false;

	const applyQuality = () => {
		const level = manualPerformance ? MAX_QUALITY : autoLevel;
		for (const id of GLOW_LAYERS) {
			if (map.getLayer(id))
				map.setLayoutProperty(id, 'visibility', level >= 2 ? 'none' : 'visible');
		}
		for (const id of ['building', 'building-edge', ...PLAN_LAYERS]) {
			if (!map.getLayer(id)) continue;
			map.setLayerZoomRange(id, level >= 3 ? 15.5 : 14, 24);
		}
		const ratio =
			level >= 2
				? 1
				: level >= 1
					? Math.min(window.devicePixelRatio || 1, 1.5)
					: Math.min(window.devicePixelRatio || 1, 2);
		if (Math.abs(map.getPixelRatio() - ratio) > 0.001) map.setPixelRatio(ratio);
		lock.setOrbitAllowed(level < MAX_QUALITY);
		if (level >= MAX_QUALITY && lock.isTurning()) lock.orbit(false);
		container.dataset.quality = String(level);
		container.dataset.performance = manualPerformance ? 'true' : 'false';
		options.onQuality?.({ level, performance: manualPerformance });
	};

	const governor = createFrameGovernor({
		auto: !software && !manualPerformance,
		onLevel(level) {
			autoLevel = level;
			applyQuality();
		},
		onFps(fps) {
			options.onFps?.(fps);
		}
	});
	applyQuality();
	map.on('render', () => {
		if (!destroyed) governor.sample();
	});
	map.on('idle', () => governor.idle());

	/** The sites that are drawn, and where they are. */
	let shown: Site[] | null = null;
	let places = directions([]);

	const reportView = createReport(() => {
		if (destroyed) return;
		const { center, zoom, bearing, pitch } = motion.view();
		options.onView({
			lat: center.lat,
			lon: center.lng,
			zoom,
			pitch,
			heading: (bearing + 360) % 360,
			inView:
				shown &&
				countInView(
					places,
					motion.actual(),
					{ width: container.clientWidth, height: container.clientHeight },
					flat
				)
		});
	});
	map.on('move', reportView);
	map.on('moveend', reportView);

	/** Sites to bring into view: until the map is ready, and while the camera is on its way. */
	let framing: { sites: Site[]; moves: number } | null = null;
	let covered = { top: 0, right: 0, bottom: 0, left: 0 };
	let ready = false;
	function frame(sites: Site[]) {
		const { clientWidth: width, clientHeight: height } = container;
		const view = frameView(sites, { width, height, covered }, flat);
		if (!view) return;
		if (ready) {
			const { center, zoom, bearing } = view;
			motion.approach({ center: [center.lng, center.lat], zoom, bearing });
		}
		framing = { sites, moves: motion.moves() };
	}

	let myLocation: { lon: number; lat: number } | null = null;
	const updateLocation = () => {
		container.dataset.location = myLocation ? 'true' : 'false';
		map.getSource<GeoJSONSource>(LOCATION_SOURCE)?.setData(locationData(myLocation));
	};

	let coverageMetric: CoverageMetric | null = null;
	let heatmapOn = false;
	let capacityOn = false;
	let radiusNear: Near | null = null;
	let measuring = false;
	let measurePoints: MeasurePoint[] = [];
	const updateHeatmap = () => {
		container.dataset.heatmap = heatmapOn ? 'true' : 'false';
		map
			.getSource<GeoJSONSource>(HEATMAP_SOURCE)
			?.setData(
				heatmapOn && shown ? heatmapData(shown) : { type: 'FeatureCollection', features: [] }
			);
	};
	const updateCapacity = () => {
		container.dataset.capacity = capacityOn ? 'true' : 'false';
		map
			.getSource<GeoJSONSource>(CAPACITY_SOURCE)
			?.setData(
				capacityOn && shown ? capacityData(shown) : { type: 'FeatureCollection', features: [] }
			);
	};
	const updateRadius = () => {
		container.dataset.radius = radiusNear ? 'true' : 'false';
		map.getSource<GeoJSONSource>(RADIUS_SOURCE)?.setData(radiusData(radiusNear));
	};
	const updateCoverage = () => {
		container.dataset.coverage = coverageMetric ?? '';
		map
			.getSource<GeoJSONSource>(COVERAGE_SOURCE)
			?.setData(
				coverageMetric && shown
					? coverageData(shown, coverageMetric, map.getZoom())
					: { type: 'FeatureCollection', features: [] }
			);
	};
	const updateMeasure = () => {
		const [from, to] = measurePoints;
		const result = from && to ? measureResult(from, to) : null;
		container.dataset.measure = result ? measureLabel(result) : '';
		map.getSource<GeoJSONSource>(MEASURE_SOURCE)?.setData(rulerData(measurePoints));
	};
	const addMeasurePoint = (point: MeasurePoint) => {
		if (!measuring) return;
		measurePoints = measurePoints.length >= 2 ? [point] : [...measurePoints, point];
		updateMeasure();
		const [from, to] = measurePoints;
		if (from && to) {
			measuring = false;
			container.dataset.measuring = 'false';
			updateCursor();
			options.onMeasure?.(measureResult(from, to));
		}
	};

	// --- Sites --------------------------------------------------------------------------------

	const imageRatio = Math.ceil(map.getPixelRatio());
	map.setMissingStyleImageResolver((id) => {
		const image = drawMarker(id, imageRatio);
		if (image) map.addImage(id, image, { pixelRatio: imageRatio });
	});

	let sites: boolean | null = null;
	let relationSites = new Map<number, Site>();
	const showSites = () => {
		if (data) map.getSource<GeoJSONSource>(SITES_SOURCE)?.setData(data.collection);
		markSelected();
	};
	const updateRelations = () => {
		const { collection, byId } = relationData(lock.selected(), shown ?? []);
		relationSites = byId;
		container.dataset.relations = String(byId.size);
		map.getSource<GeoJSONSource>(RELATIONS_SOURCE)?.setData(collection);
	};
	function setShown(next: Site[]) {
		if (next.length === shown?.length && next.every((site, i) => site === shown?.[i])) return;
		shown = next;
		places = directions(next.map(({ position }) => position));
		data = siteMarkers(next);
		showSites();
		lock.redraw();
		updateRelations();
		updateHeatmap();
		updateCapacity();
		updateCoverage();
		reportView();
	}
	map.on('sourcedata', (event) => {
		const top = map.getLayersOrder().at(-1);
		if (event.sourceId !== SITES_SOURCE || !event.tile || !top) return;
		// New markers can wait for their turn to be placed while the old ones are gone already.
		// Any change to the order of the layers places them in the next frame, even one that is none.
		map.moveLayer(top);
	});
	/** Hides the ordinary name of the selected site, which has one of its own. */
	const markSelected = () => {
		if (!map.getSource(SITES_SOURCE)) return;
		map.removeFeatureState({ source: SITES_SOURCE });
		const selected = lock.selected();
		const marker = selected && data?.at(selected);
		if (marker) {
			map.setFeatureState({ source: SITES_SOURCE, id: marker.id }, { selected: true });
		}
	};
	map.on('style.load', () => {
		// Tiles far from the camera default to a lower zoom, which would leave clusters at the edges of
		// a view past zoom 5. One zoom level per screen costs about 50 small tiles at full pitch.
		map.setSourceTileLodParams(1, 8, SITES_SOURCE);
		showSites();
		lock.styled();
		updateRelations();
		updateLocation();
		updateMeasure();
		updateHeatmap();
		updateCapacity();
		updateRadius();
		updateCoverage();
		applyQuality();
		applyFlatStyle();
		ready = true;
		if (framing && motion.moves() === framing.moves) frame(framing.sites);
	});
	options.sites.then(
		(loaded) => {
			if (destroyed) return;
			sites = true;
			// The page may have chosen among them already.
			if (!shown) setShown(loaded);
			update();
		},
		() => {
			sites = false;
			update();
		}
	);

	/** The marker nearest to the point, within reach of a mouse or a finger. */
	function markerAt(point: { x: number; y: number }, reach: number) {
		if (!map.getLayer(MARKER_LAYER)) return;
		// While the map turns, MapLibre finds markers where they were up to half a second ago.
		const turning = performance.now() - lock.lastTurned() < 500;
		const search = turning ? reach + 40 : reach;
		const box: [PointLike, PointLike] = [
			[point.x - search, point.y - search],
			[point.x + search, point.y + search]
		];
		// Features do not say which copy of the world they were found in.
		const { lng } = map.unproject([point.x, point.y]);
		return map
			.queryRenderedFeatures(box, { layers: [CLUSTER_LAYER, MARKER_LAYER] })
			.map((feature) => {
				const position = (feature.geometry as Point).coordinates as [number, number];
				const at = map.project([nearestLng(position[0], lng), position[1]]);
				return { feature, position, distance: Math.hypot(at.x - point.x, at.y - point.y) };
			})
			.filter(({ distance }) => !turning || distance <= reach + MARKER_RADIUS)
			.sort((a, b) => a.distance - b.distance)[0];
	}

	function relationAt(point: { x: number; y: number }, reach: number): Site | undefined {
		if (!map.getLayer(RELATION_POINT_LAYER) || !map.getLayer(RELATION_LINE_LAYER)) return;
		const box: [PointLike, PointLike] = [
			[point.x - reach, point.y - reach],
			[point.x + reach, point.y + reach]
		];
		const layer = map.queryRenderedFeatures(box, { layers: [RELATION_POINT_LAYER] }).length
			? RELATION_POINT_LAYER
			: RELATION_LINE_LAYER;
		const feature = map.queryRenderedFeatures(box, { layers: [layer] })[0];
		const id = feature?.properties?.id;
		return typeof id === 'number' ? relationSites.get(id) : undefined;
	}

	async function choose({ feature, position }: NonNullable<ReturnType<typeof markerAt>>) {
		if (feature.layer.id === CLUSTER_LAYER) {
			const moves = motion.moves();
			const chosen = lock.selected();
			const zoom = await map
				.getSource<GeoJSONSource>(SITES_SOURCE)
				?.getClusterExpansionZoom(feature.properties.cluster_id)
				.catch(() => undefined);
			// Something else was chosen or moved while the cluster worked out its zoom.
			const late = motion.moves() !== moves || lock.selected() !== chosen;
			if (zoom !== undefined && !late && !destroyed) {
				motion.fly({ center: position, zoom: clusterZoom(zoom, map.getZoom()) });
			}
			return;
		}
		const id = feature.id as number;
		const point = data?.points.get(id);
		if (!point) return;
		const { marker, sites } = point;
		options.onChoose(sites);
		// One site is for the page to select. Of several the map shows the point, unless the page
		// selected one already. Rendered features are rounded to the tile grid, so not `position`.
		if (sites.length > 1 && !lock.selected()) {
			const { geometry, properties } = marker;
			lock.visit(geometry.coordinates as [number, number], properties.precision);
		}
	}

	map.on('click', ({ point, originalEvent, lngLat: clicked }) => {
		const lngLat = clicked.wrap();
		const touch = (originalEvent as PointerEvent).pointerType !== 'mouse';
		const reach = touch ? TOUCH_REACH : MOUSE_REACH;
		const hit = markerAt(point, reach);
		if (measuring) {
			const at =
				hit && hit.feature.layer.id !== CLUSTER_LAYER
					? (() => {
							const [lon, lat] = (hit.feature.geometry as Point).coordinates as [number, number];
							return { lon, lat };
						})()
					: { lon: lngLat.lng, lat: lngLat.lat };
			motion.pressed(originalEvent as MouseEvent);
			addMeasurePoint(at);
			return;
		}
		if (hit) {
			motion.pressed(originalEvent);
			choose(hit);
			return;
		}
		const neighbor = relationAt(point, touch ? TOUCH_REACH : 10);
		if (!neighbor) return;
		motion.pressed(originalEvent);
		options.onChoose([neighbor]);
	});
	map.on('zoomend', () => {
		if (coverageMetric) updateCoverage();
	});

	const canvas = map.getCanvas();
	const help = document.createElement('p');
	help.id = 'map-help';
	help.hidden = true;
	help.textContent =
		'Arrow keys move the map, plus and minus zoom. Enter opens the site nearest to the cross in the center.';
	canvas.setAttribute('aria-describedby', help.id);
	const cross = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	cross.setAttribute('class', 'map-cross');
	cross.setAttribute('aria-hidden', 'true');
	const arms = document.createElementNS('http://www.w3.org/2000/svg', 'path');
	arms.setAttribute('d', 'M12 0V9M12 15V24M0 12H9M15 12H24');
	cross.append(arms);
	container.append(cross, help);
	canvas.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter' || event.repeat) return;
		const { clientWidth: width, clientHeight: height } = container;
		const hit = markerAt({ x: width / 2, y: height / 2 }, Math.max(width, height) / 2);
		if (hit) choose(hit);
		else {
			const neighbor = relationAt({ x: width / 2, y: height / 2 }, TOUCH_REACH);
			if (neighbor) options.onChoose([neighbor]);
		}
	});

	let mouse: { x: number; y: number } | null = null;
	const updateCursor = () => {
		if (measuring) {
			canvas.style.cursor = 'crosshair';
			return;
		}
		if (!mouse || (map.isMoving() && !lock.isTurning())) return;
		canvas.style.cursor = markerAt(mouse, MOUSE_REACH) || relationAt(mouse, 10) ? 'pointer' : '';
	};
	map.on('mousemove', ({ point }) => {
		mouse = point;
		updateCursor();
	});
	// The map can also move under a mouse at rest.
	map.on('idle', updateCursor);

	// --- Status -------------------------------------------------------------------------------

	let lost = false;
	/** Whether the tile provider answers. Null until known. */
	let tiles: boolean | null = null;
	let drawn = false;
	let failures = 0;
	/** Tiles that failed and have not loaded since, by `z/x/y`. */
	const failed = new Map<string, { x: number; y: number; z: number; retries: number }>();
	let watchdog: ReturnType<typeof setTimeout> | undefined;
	let retry: ReturnType<typeof setTimeout> | undefined;

	function update() {
		if (destroyed) return;
		if (lost) report('lost');
		else if (sites === false) report('no-sites');
		else if (tiles === false) report('no-tiles');
		else report(drawn ? 'live' : 'starting');
	}

	const isTileSource = (id: string | undefined) => id !== undefined && tileSources.includes(id);

	const tileKey = ({ x, y, z }: { x: number; y: number; z: number }) => `${z}/${x}/${y}`;

	function scheduleRetry() {
		retry ??= setTimeout(retryTiles, TILE_RETRY);
	}

	function retryTiles() {
		clearTimeout(retry);
		retry = undefined;
		if (lost) return;
		const due = [...failed.values()].filter(
			(tile) => tiles === false || tile.retries < TILE_RETRIES
		);
		for (const tile of due) tile.retries++;
		for (const id of tileSources) {
			const source = map.getSource<VectorTileSource>(id);
			// MapLibre never asks again for a tile that failed, unless it is named.
			if (source?.tiles) map.refreshTiles(id, due);
			else if (tiles === false) source?.setUrl(tilesUrl);
		}
		if (due.length > 0) watch();
		// A tile that fails again schedules the next round itself, a silent provider does not.
		if (tiles === false) scheduleRetry();
	}

	/** Every failed tile gets its full number of retries again. */
	function forgiveTiles() {
		for (const tile of failed.values()) tile.retries = 0;
	}

	const onOnline = () => {
		forgiveTiles();
		retryTiles();
	};

	function setTiles(reachable: boolean) {
		failures = 0;
		if (tiles === reachable) return;
		tiles = reachable;
		if (reachable) forgiveTiles();
		else scheduleRetry();
		if (coastline && map.getLayer(COASTLINE_LAYER)) {
			map.setLayerZoomRange(
				COASTLINE_LAYER,
				reachable ? (coastline.minzoom ?? 0) : 0,
				reachable ? (coastline.maxzoom ?? 24) : 24
			);
		}
		// Back on screen, and so live, with the next frame.
		drawn = false;
		if (!reachable) update();
	}

	const tilesSettled = () => tileSources.every((id) => map.isSourceLoaded(id));

	/** A dead connection reports nothing at all, so silence while tiles are loading counts too. */
	function watch() {
		watchdog ??= setTimeout(() => {
			watchdog = undefined;
			if (!lost && !tilesSettled()) setTiles(false);
		}, TILE_TIMEOUT);
	}
	function stopWatching() {
		clearTimeout(watchdog);
		watchdog = undefined;
	}
	/** The provider answered: the silence starts over if more tiles are on their way. */
	function heard() {
		stopWatching();
		if (!tilesSettled()) watch();
	}
	watch();

	map.on('sourcedataloading', (event) => {
		if (isTileSource(event.sourceId)) watch();
	});
	map.on('sourcedata', (event) => {
		if (!isTileSource(event.sourceId) || event.tile?.state !== 'loaded') return;
		failed.delete(tileKey(event.tile.tileID.canonical));
		setTiles(true);
		heard();
		lock.measure();
	});
	map.on('idle', stopWatching);
	map.on('error', (event) => {
		// Errors that come from a source carry its fields, which the type leaves out.
		const { sourceId, tile } = event as ErrorEvent & { sourceId?: string; tile?: Tile };
		if (!isTileSource(sourceId)) {
			console.error(event.error);
			return;
		}
		if (!tile) {
			setTiles(false);
			return;
		}
		const { x, y, z } = tile.tileID.canonical;
		const key = tileKey({ x, y, z });
		const known = failed.get(key);
		// A tile that keeps failing says nothing new about the provider.
		if (!known) {
			failed.set(key, { x, y, z, retries: 0 });
			failures++;
		}
		// A small screen may ask for fewer tiles than that, so none of them loading is enough.
		if (failures >= TILE_FAILURES || (tiles === null && tilesSettled())) setTiles(false);
		if (!known || known.retries < TILE_RETRIES) scheduleRetry();
		heard();
	});
	map.on('render', () => {
		if (drawn || !tiles || !sites || !map.isSourceLoaded(SITES_SOURCE)) return;
		drawn = true;
		update();
	});
	map.on('webglcontextlost', () => {
		lost = true;
		drawn = false;
		governor.idle();
		// The rebuilt style loads its tiles again.
		if (tiles) tiles = null;
		failed.clear();
		stopWatching();
		lock.lost();
		update();
	});
	map.on('webglcontextrestored', () => {
		lost = false;
		watch();
		if (tiles === false) scheduleRetry();
		update();
	});
	addEventListener('online', onOnline);
	update();
	reportView();

	return {
		zoomIn: () => motion.zoomBy(1),
		zoomOut: () => motion.zoomBy(-1),
		world,
		flat: (on) => motion.setFlat(on),
		show: setShown,
		weight(byCapacity) {
			if (map.getLayer(CLUSTER_LAYER)) {
				map.setLayoutProperty(CLUSTER_LAYER, 'text-field', clusterLabel(byCapacity));
			}
		},
		viewBounds() {
			const bounds = map.getBounds();
			const west = bounds.getWest();
			const east = bounds.getEast();
			// The whole flat map can be a rounding error short of a full turn.
			if (!Number.isFinite(west) || !Number.isFinite(east) || east - west >= 359.99) {
				return { west: -180, south: -90, east: 180, north: 90 };
			}
			const normalize = (lon: number) => {
				const value = ((((lon + 180) % 360) + 360) % 360) - 180;
				return value === -180 && lon > 0 ? 180 : value;
			};
			return {
				west: normalize(west),
				south: Math.max(-90, bounds.getSouth()),
				east: normalize(east),
				north: Math.min(90, bounds.getNorth())
			};
		},
		goTo(position) {
			framing = null;
			motion.fly({
				center: [position.lon, position.lat],
				zoom: Math.max(10, Math.min(map.getZoom(), 13))
			});
		},
		performance(on) {
			if (manualPerformance === on) return;
			manualPerformance = on;
			governor.setAuto(!software && !on);
			governor.reset();
			applyQuality();
		},
		frame,
		locate(position) {
			myLocation = position;
			framing = null;
			updateLocation();
			motion.fly({
				center: [position.lon, position.lat],
				zoom: Math.max(map.getZoom(), LOCATION_ZOOM)
			});
		},
		clearLocation() {
			myLocation = null;
			updateLocation();
		},
		measure(on) {
			measuring = on;
			container.dataset.measuring = on ? 'true' : 'false';
			updateCursor();
		},
		setMeasure(points) {
			measurePoints = points ? [...points] : [];
			updateMeasure();
		},
		coverage(metric) {
			coverageMetric = metric;
			updateCoverage();
		},
		heatmap(on) {
			heatmapOn = on;
			updateHeatmap();
		},
		capacity(on) {
			capacityOn = on;
			updateCapacity();
		},
		radius(near) {
			radiusNear = near;
			updateRadius();
		},
		saveLink: motion.saveLink,
		select(site, { stay = false } = {}) {
			framing = null;
			lock.select(site, stay);
			markSelected();
			updateRelations();
			reportView();
		},
		outline: lock.outline,
		inset(area) {
			covered = area;
			lock.inset(area);
			// The panel that opens or closes with a search result comes a moment after it.
			if (framing && motion.isFlying() && motion.moves() === framing.moves) frame(framing.sites);
		},
		release() {
			lock.release();
			markSelected();
			updateRelations();
			reportView();
		},
		orbit: lock.orbit,
		destroy() {
			destroyed = true;
			reportView.cancel();
			lock.remove();
			motion.remove();
			help.remove();
			cross.remove();
			stopWatching();
			clearTimeout(retry);
			removeEventListener('online', onOnline);
			governor.idle();
			map.remove();
			delete container.dataset.status;
			delete container.dataset.quality;
			delete container.dataset.performance;
			delete container.dataset.relations;
			delete container.dataset.location;
			delete container.dataset.heatmap;
			delete container.dataset.capacity;
			delete container.dataset.coverage;
			delete container.dataset.radius;
			delete container.dataset.measure;
			delete container.dataset.measuring;
			delete container.dataset.flat;
		}
	};
}
