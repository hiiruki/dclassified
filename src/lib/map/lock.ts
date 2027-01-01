import type { Feature, FeatureCollection, Position } from 'geojson';
import type {
	ExpressionSpecification,
	GeoJSONSource,
	GeoJSONSourceSpecification,
	LayerSpecification,
	Map as MapLibreMap
} from 'maplibre-gl';
import type { Facility, Precision } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import {
	AREA_MARK_ZOOM,
	buildingZoom,
	cameraDistance,
	pixelsPerMeter,
	placeZoom
} from './camera.ts';
import { colors } from './colors.ts';
import { circle, grow, heightOf, type Ring, reach } from './footprint.ts';
import { isArea, type MarkerProperties, markerLook, siteProperties } from './markers.ts';
import type { Motion } from './motion.ts';
import { bracketDepth, createReticle, onScreen } from './reticle.ts';
import type { SiteMap, SiteMapOptions } from './types.ts';

const LOCK_SOURCE = 'lock';
/** Meters a building is drawn high when the tiles do not say. Never shown as a number. */
const LOW = 5;
/** Meters around a site without an outline that the brackets take in */
const ASSUMED_REACH = 40;
/** Milliseconds to correct the zoom when the outline arrives after the flight */
const REFIT = 600;
/** Milliseconds to follow a panel */
const SHIFT = 200;
const PITCH = 62;

type Kind = 'site' | 'orbit' | 'edge' | 'volume' | 'rim';
const only = (kind: Kind): ['==', ['get', 'kind'], Kind] => ['==', ['get', 'kind'], kind];

/** 3D layers hidden on the flat map, where the footprint edge is enough. */
export const LOCK_EXTRUSION_LAYERS = ['lock-volume', 'lock-rim'] as const;

export const lockSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] },
	// Simplified, the volume would cut into the building it wraps.
	tolerance: 0
};

/**
 * Under the volumes of the buildings around, which are translucent: the locked building shines
 * through a tower in front of it.
 */
export const lockLayers: LayerSpecification[] = [
	{
		id: 'lock-orbit',
		type: 'line',
		source: LOCK_SOURCE,
		minzoom: 14,
		filter: only('orbit'),
		paint: { 'line-color': colors.lock, 'line-width': 1.5, 'line-dasharray': [2, 3] }
	},
	{
		id: 'lock-glow',
		type: 'line',
		source: LOCK_SOURCE,
		minzoom: 13,
		filter: only('edge'),
		layout: { 'line-join': 'round' },
		paint: {
			'line-color': colors.lock,
			'line-width': 22,
			'line-blur': 20,
			'line-opacity': 0.5
		}
	},
	{
		id: 'lock-edge',
		type: 'line',
		source: LOCK_SOURCE,
		minzoom: 13,
		filter: only('edge'),
		layout: { 'line-join': 'round' },
		paint: { 'line-color': colors.lock, 'line-width': 1.5 }
	},
	{
		id: 'lock-volume',
		type: 'fill-extrusion',
		source: LOCK_SOURCE,
		minzoom: 13,
		filter: only('volume'),
		paint: {
			'fill-extrusion-color': colors.lock,
			'fill-extrusion-height': ['get', 'height'],
			'fill-extrusion-opacity': 0.55
		}
	},
	{
		// Extrusions have no outline: a thin wall along the roof stands in for one.
		id: 'lock-rim',
		type: 'fill-extrusion',
		source: LOCK_SOURCE,
		minzoom: 13,
		filter: only('rim'),
		paint: {
			'fill-extrusion-color': colors.lock,
			'fill-extrusion-base': ['get', 'height'],
			'fill-extrusion-height': ['+', ['get', 'height'], 0.3]
		}
	}
];

/** An opacity that takes the mark of a vague location away up close. */
const unlessTooClose = (opacity: number): ExpressionSpecification => [
	'step',
	['zoom'],
	opacity,
	AREA_MARK_ZOOM.country,
	['match', ['get', 'precision'], 'country', 0, opacity],
	AREA_MARK_ZOOM.city,
	['match', ['get', 'precision'], ['city', 'country'], 0, opacity]
];

/** The filter hides the marker the selected site would have. */
const ALONE: ExpressionSpecification = ['get', 'alone'];
const MARKER_OPACITY: ExpressionSpecification = [
	'step',
	['zoom'],
	1,
	5,
	['case', ALONE, 1, ['match', ['get', 'precision'], ['building', 'address'], 0, 1]],
	AREA_MARK_ZOOM.country,
	['case', ALONE, 1, ['match', ['get', 'precision'], 'city', 1, 0]],
	AREA_MARK_ZOOM.city,
	['case', ALONE, 1, 0]
];

export const lockLabelLayers: LayerSpecification[] = [
	{
		// Clears the ring, or the marker of some building would seem to be what it marks.
		id: 'lock-clearing',
		type: 'circle',
		source: LOCK_SOURCE,
		filter: [
			'all',
			only('site'),
			['match', ['get', 'precision'], ['city', 'country'], true, false]
		],
		paint: {
			'circle-radius': 23,
			'circle-pitch-scale': 'viewport',
			'circle-color': colors.ground,
			'circle-opacity': unlessTooClose(0.85)
		}
	},
	{
		// Above what the clearing covers, and far out, where its own marker has gone into a cluster.
		id: 'lock-marker',
		type: 'symbol',
		source: LOCK_SOURCE,
		filter: only('site'),
		layout: markerLook.layout,
		paint: {
			...markerLook.paint,
			'icon-opacity': MARKER_OPACITY,
			'text-opacity': MARKER_OPACITY
		}
	},
	{
		id: 'lock-name',
		type: 'symbol',
		source: LOCK_SOURCE,
		filter: ['all', only('site'), ['!=', ['get', 'name'], null]],
		layout: {
			'text-field': ['get', 'name'],
			'text-font': ['Sometype Mono Bold'],
			'text-size': 14,
			'text-max-width': 20,
			'text-anchor': 'top',
			// Pixels below the site, in the unit of the offset.
			'text-offset': [
				'interpolate',
				['linear'],
				['get', 'below'],
				0,
				['literal', [0, 0]],
				1400,
				['literal', [0, 100]]
			],
			'text-allow-overlap': true
		},
		paint: {
			'text-color': colors.site,
			'text-halo-color': colors.ground,
			'text-halo-width': 2,
			'text-opacity': unlessTooClose(1)
		}
	}
];

export function createLock(
	map: MapLibreMap,
	motion: Motion,
	{ container, reducedMotion, onOrbit }: SiteMapOptions,
	/** The marker drawn where a site is, if the shown sites have one there */
	markerOf: (site: Site) => MarkerProperties | undefined
) {
	const reticle = createReticle(map, container, reducedMotion);
	reticle.aim(null);

	let selected: Site | null = null;
	let footprint: Ring[] | null = null;
	/** Of the building, from the tiles. Null until they had it. */
	let height: number | null = null;

	/** The camera is on its way to the site. */
	let coming = false;
	let turning = false;
	let lastTurned = Number.NEGATIVE_INFINITY;
	let turnOnArrival = false;
	/** False until the style is drawn, and while the context is lost. */
	let ready = false;
	/** The camera waits for that. */
	let waiting = false;
	/**
	 * A place to look at from afar: a vague site, or a point to choose a site from. As long as the
	 * visitor does not move the camera, panels must not cover it.
	 */
	let place: { position: [number, number]; precision: Precision; moves: number } | null = null;

	const reachOf = (site: Site) => (footprint ? reach(site.position, footprint) : null);
	let covered: Parameters<SiteMap['inset']>[0] = { top: 0, right: 0, bottom: 0, left: 0 };
	const zoomFor = (site: Site) =>
		buildingZoom(reachOf(site), site.position[1], {
			width: container.clientWidth - covered.left - covered.right,
			height: container.clientHeight - covered.top - covered.bottom
		});

	let flat = false;

	/** Pixels from the site down to its name: under the ring, or under the brackets. */
	function labelOffset(site: Site) {
		if (isArea(site.precision)) return 27;
		const pixels = pixelsPerMeter(zoomFor(site), site.position[1]);
		const around = (reachOf(site) ?? ASSUMED_REACH) * pixels;
		return bracketDepth(around, flat ? 0 : PITCH, cameraDistance(container.clientHeight)) + 8;
	}

	/** Whether the page was told that the site is orbited, or will be on arrival. */
	let announced = false;
	/** Automatic orbit may be off when the map has stepped down for slow drawing. */
	let orbitAllowed = true;
	function announce(on: boolean) {
		if (flat) on = false;
		turnOnArrival = on;
		if (on === announced) return;
		announced = on;
		onOrbit(on);
	}

	function draw() {
		if (!selected) reticle.aim(null);
		else {
			const around = reachOf(selected) ?? ASSUMED_REACH;
			const { precision } = selected;
			reticle.aim({
				position: selected.position,
				areaUntil: isArea(precision) ? AREA_MARK_ZOOM[precision] : null,
				footprint,
				reach: around,
				height: footprint ? (height ?? LOW) : 0,
				orbit: orbitRadius(around)
			});
		}
		if (ready) map.getSource<GeoJSONSource>(LOCK_SOURCE)?.setData(features());
	}

	function features(): FeatureCollection {
		if (!selected) return { type: 'FeatureCollection', features: [] };
		const { position, precision } = selected;
		const marker = markerOf(selected);
		const all: Feature[] = [
			{
				type: 'Feature',
				geometry: { type: 'Point', coordinates: position },
				properties: {
					kind: 'site' satisfies Kind,
					below: labelOffset(selected),
					...siteProperties(selected),
					...marker,
					alone: !marker,
					name: siteProperties(selected).name
				}
			}
		];
		const add = (kind: Kind, coordinates: Position[][], more = {}) =>
			all.push({
				type: 'Feature',
				geometry: { type: 'Polygon', coordinates },
				properties: { kind, ...more }
			});
		if (!isArea(precision)) {
			add('orbit', [circle(position, orbitRadius(reachOf(selected) ?? ASSUMED_REACH))]);
		}
		for (const ring of footprint ?? []) {
			// A little larger than the building of the tiles, which stands inside.
			const top = (height ?? LOW) + 0.5;
			add('edge', [ring]);
			add('volume', [grow(ring, 0.5)], { height: top });
			add('rim', [grow(ring, 0.9), grow(ring, -0.3)], { height: top });
		}
		return { type: 'FeatureCollection', features: all };
	}

	/** Looks the building up in the tiles that are there by now. */
	function measure() {
		if (!footprint || height !== null || !ready) return;
		const [[west = 0, south = 0] = [], [east = 0, north = 0] = []] = [Math.min, Math.max].map(
			(pick) => [0, 1].map((axis) => pick(...(footprint ?? []).flat().map((at) => at[axis] ?? 0)))
		);
		const buildings = map
			.querySourceFeatures('tiles', { sourceLayer: 'building' })
			.flatMap(({ geometry, properties }) => {
				if (typeof properties.render_height !== 'number' || properties.hide_3d) return [];
				const polygons =
					geometry.type === 'Polygon'
						? [geometry.coordinates]
						: geometry.type === 'MultiPolygon'
							? geometry.coordinates
							: [];
				return polygons.flatMap(([ring]) =>
					ring?.some(([x = 0, y = 0]) => x >= west && x <= east && y >= south && y <= north)
						? [{ height: properties.render_height as number, ring }]
						: []
				);
			});
		height = heightOf(footprint, buildings);
		if (height !== null) draw();
	}

	function arrive() {
		reticle.close(true);
		measure();
		if (turnOnArrival) turn();
		refit();
	}

	function turn() {
		turning = true;
		motion.turn(() => {
			turning = false;
			lastTurned = performance.now();
			announce(false);
		});
	}

	/** The outline or the free part of the screen changed. */
	function refit(duration = REFIT) {
		if (selected && !isArea(selected.precision)) motion.refit(zoomFor(selected), duration);
	}

	/** Whether a place is on the screen, and clear of the panels. */
	function visibility(position: [number, number]) {
		const at = onScreen(map, container, position);
		const { clientWidth: width, clientHeight: height } = container;
		const within = ({ top, right, bottom, left }: typeof covered) =>
			at !== null &&
			at.x >= left &&
			at.x <= width - right &&
			at.y >= top &&
			at.y <= height - bottom;
		const { top, right, bottom, left } = covered;
		const margin = { top: top + 30, right: right + 30, bottom: bottom + 30, left: left + 30 };
		return { visible: within({ top: 0, right: 0, bottom: 0, left: 0 }), clear: within(margin) };
	}

	/** Brings a place into view, closer if that shows more, and never outward for one in view. */
	function visit() {
		if (!place) return;
		const { position, precision } = place;
		const { visible, clear } = visibility(position);
		const zoom = placeZoom(precision, visible ? map.getZoom() : 0);
		if (zoom === null && clear) return;
		motion.approach({ center: position, zoom: zoom ?? map.getZoom() });
	}

	/** Takes the camera to the selected site. */
	function go() {
		waiting = !ready;
		if (!selected) return;
		const { position, precision } = selected;
		if (isArea(precision)) {
			place = { position, precision, moves: motion.moves() };
			if (!waiting) visit();
			return;
		}
		if (waiting) {
			motion.promise(position, zoomFor(selected));
			return;
		}
		if (motion.isFitted()) {
			arrive();
			return;
		}
		reticle.close(false);
		coming = true;
		motion.approach(
			{ center: position, zoom: zoomFor(selected) },
			{
				fitted: true,
				done(arrived) {
					coming = false;
					if (arrived) {
						arrive();
						return;
					}
					reticle.close(true);
					announce(false);
				}
			}
		);
	}

	return {
		select(site: Site, stay: boolean) {
			motion.cut();
			if (site.id !== selected?.id) {
				motion.letGo();
				footprint = null;
				height = null;
			}
			selected = site;
			place = null;
			draw();
			announce(!stay && !reducedMotion && orbitAllowed && !flat && !isArea(site.precision));
			if (stay) {
				waiting = false;
				reticle.close(true);
				motion.hold(site.position);
			} else go();
			// Not before, because the address may be a new link already. A promise is written by itself.
			if (!waiting) motion.saveLink();
		},
		outline(rings: Facility['footprint']) {
			if (!selected || isArea(selected.precision)) return;
			footprint = rings;
			height = null;
			draw();
			measure();
			refit();
		},
		inset(area: typeof covered) {
			covered = area;
			motion.inset(area);
			refit(SHIFT);
			// The camera was close enough to stay, and now a panel lies over the place.
			if (place && !motion.isHeld() && motion.moves() === place.moves) visit();
			// The name keeps clear of the brackets, which have another size now.
			if (selected) draw();
		},
		/** Shows a point where the visitor chooses between sites, without selecting one. */
		visit(position: [number, number], precision: Precision) {
			place = { position, precision, moves: motion.moves() };
			visit();
		},
		/** The container has another size. */
		refit() {
			motion.reframe();
			refit(0);
		},
		release() {
			motion.stop();
			motion.letGo();
			motion.saveLink();
			announce(false);
			waiting = false;
			place = null;
			selected = null;
			footprint = null;
			height = null;
			draw();
		},
		orbit(on: boolean) {
			if (!on) {
				if (turning) motion.stop();
				// A flight goes on, and ends at rest.
				announce(false);
				return;
			}
			if (flat || !selected || isArea(selected.precision)) return;
			announce(true);
			if (!coming && !turning) go();
		},
		selected: () => selected,
		setFlat(on: boolean) {
			flat = on;
			if (on) {
				if (turning) motion.stop();
				announce(false);
			}
			if (selected) draw();
		},
		setOrbitAllowed(on: boolean) {
			orbitAllowed = on;
		},
		/** Other sites are shown. */
		redraw() {
			if (selected) draw();
		},
		isTurning: () => turning,
		/** When the last orbit ended; now while one is running. */
		lastTurned: () => (turning ? performance.now() : lastTurned),
		/** Tiles arrived: the building may be among them. */
		measure,
		/** The style is there, for the first time or after a lost context. */
		styled() {
			ready = true;
			motion.freeze(false);
			draw();
			if (waiting) go();
		},
		lost() {
			waiting ||= coming || turning;
			const resume = turnOnArrival;
			ready = false;
			motion.freeze(true);
			motion.stop();
			if (waiting) announce(resume);
		},
		remove: reticle.remove
	};
}

/** Clear of the building, with room for a small one to be seen in its surroundings. */
const orbitRadius = (around: number) => Math.max(50, around * 1.4);
