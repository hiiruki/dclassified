import type {
	ExpressionSpecification,
	FilterSpecification,
	LayerSpecification,
	StyleSpecification
} from 'maplibre-gl';
import { colors } from './colors.ts';

/** The bundled coastline: the world view, and all that is left when the tiles are down. */
export const COASTLINE_LAYER = 'coastline';

/** Wide blurred lines under the major roads. The only part of the style that is pure decoration. */
export const GLOW_LAYERS = ['glow-major', 'glow-motorway'] as const;

export const COUNTRY_LAYER = 'place-country';

/** Building footprints used instead of extrusions on the flat map. */
export const PLAN_LAYERS = ['building-plan', 'building-plan-edge'] as const;

const TILES = 'tiles';
const COASTLINE = 'coastline';

const NAME: ExpressionSpecification = [
	'coalesce',
	['get', 'name:latin'],
	['get', 'name_en'],
	['get', 'name']
];

type Anchor =
	| 'center'
	| 'top'
	| 'bottom'
	| 'left'
	| 'right'
	| `${'top' | 'bottom'}-${'left' | 'right'}`;
const ANCHORS: Anchor[] = [
	'center',
	'top',
	'bottom',
	'left',
	'right',
	'top-left',
	'top-right',
	'bottom-left',
	'bottom-right'
];

const MEDIUM = 'Sometype Mono Medium';
const BOLD = 'Sometype Mono Bold';

/** Value by zoom, in `zoom, value` pairs. */
const byZoom = (...stops: number[]): ExpressionSpecification => [
	'interpolate',
	['exponential', 1.4],
	['zoom'],
	...(stops as [number, number])
];

const roads = (...classes: string[]): FilterSpecification => [
	'all',
	['match', ['get', 'class'], classes, true, false],
	['!=', ['get', 'brunnel'], 'tunnel']
];

/** Ramps are drawn at a fraction of the width of the road they belong to. */
const rampScaled = (...stops: number[]): ExpressionSpecification =>
	[
		'interpolate',
		['exponential', 1.4],
		['zoom'],
		...stops.map((stop, i) =>
			i % 2 === 0 ? stop : ['case', ['==', ['get', 'ramp'], 1], stop * 0.5, stop]
		)
	] as unknown as ExpressionSpecification;

function layers(): LayerSpecification[] {
	return [
		{
			id: 'ground',
			type: 'background',
			paint: {
				// Lighter from afar: space around the globe is `--ground` too.
				'background-color': ['interpolate', ['linear'], ['zoom'], 3, colors.panel, 6, colors.ground]
			}
		},
		{
			id: 'water',
			type: 'fill',
			source: TILES,
			'source-layer': 'water',
			filter: ['!=', ['get', 'brunnel'], 'tunnel'],
			paint: { 'fill-color': colors.water }
		},
		{
			id: 'shoreline',
			type: 'line',
			source: TILES,
			'source-layer': 'water',
			minzoom: 3,
			filter: ['match', ['get', 'class'], ['ocean', 'lake', 'river'], true, false],
			paint: {
				'line-color': [
					'interpolate',
					['linear'],
					['zoom'],
					4,
					colors['road-minor'],
					7,
					colors.mass
				],
				'line-width': 0.8,
				'line-opacity': byZoom(3, 0, 4, 0.9, 7, 0.7, 12, 0.5)
			}
		},
		{
			id: COASTLINE_LAYER,
			type: 'line',
			source: COASTLINE,
			// Ends once the shoreline has faded in over it, so its own paint stays right at any zoom.
			maxzoom: 4,
			layout: { 'line-join': 'round' },
			paint: { 'line-color': colors['road-minor'], 'line-width': 1 }
		},
		{
			id: 'border-region',
			type: 'line',
			source: TILES,
			'source-layer': 'boundary',
			minzoom: 5,
			filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
			paint: {
				'line-color': colors.line,
				'line-width': 0.7,
				'line-opacity': 0.3,
				'line-dasharray': [2, 4]
			}
		},
		{
			id: 'border-country',
			type: 'line',
			source: TILES,
			'source-layer': 'boundary',
			filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
			paint: { 'line-color': colors.line, 'line-width': 0.8, 'line-opacity': 0.45 }
		},
		{
			id: 'road-path',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 14,
			filter: roads('path', 'track'),
			paint: {
				'line-color': colors['road-minor'],
				'line-width': 0.7,
				'line-opacity': 0.4,
				'line-dasharray': [3, 3]
			}
		},
		{
			id: 'road-tunnel',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 10,
			filter: [
				'all',
				['==', ['get', 'brunnel'], 'tunnel'],
				[
					'match',
					['get', 'class'],
					['motorway', 'trunk', 'primary', 'secondary', 'tertiary'],
					true,
					false
				]
			],
			paint: {
				'line-color': colors.signal,
				'line-width': byZoom(10, 0.8, 17, 2),
				'line-opacity': 0.4,
				'line-dasharray': [3, 2]
			}
		},
		{
			id: 'rail',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 9,
			filter: [
				'all',
				['match', ['get', 'class'], ['rail', 'transit'], true, false],
				['!', ['has', 'service']],
				['!=', ['get', 'brunnel'], 'tunnel']
			],
			paint: {
				'line-color': colors.muted,
				'line-width': byZoom(9, 0.7, 17, 1.6),
				'line-opacity': 0.5,
				'line-dasharray': [4, 3]
			}
		},
		{
			id: 'road-minor',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 12,
			filter: roads('minor', 'service'),
			paint: {
				'line-color': colors['road-minor'],
				'line-width': byZoom(12, 0.6, 14, 0.8, 17, 2),
				// From nothing: tiles further away have no minor roads, and the grid would end in a line.
				'line-opacity': byZoom(12, 0, 13, 0.5, 16, 0.8)
			}
		},
		{
			id: 'road-secondary',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 9,
			filter: roads('secondary', 'tertiary'),
			layout: { 'line-join': 'round' },
			paint: {
				'line-color': colors['road-minor'],
				'line-width': [
					'interpolate',
					['exponential', 1.4],
					['zoom'],
					9,
					['match', ['get', 'class'], 'secondary', 0.9, 0.7],
					13,
					['match', ['get', 'class'], 'secondary', 1.9, 1.3],
					17,
					['match', ['get', 'class'], 'secondary', 4, 3]
				]
			}
		},
		{
			id: 'glow-major',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 9,
			filter: roads('trunk', 'primary'),
			layout: { 'line-join': 'round' },
			paint: {
				'line-color': colors.signal,
				'line-width': rampScaled(9, 4, 13, 10, 17, 24),
				'line-blur': byZoom(9, 4, 13, 10, 17, 24),
				'line-opacity': byZoom(9, 0.3, 16, 0.55)
			}
		},
		{
			id: 'glow-motorway',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 6,
			filter: roads('motorway'),
			layout: { 'line-join': 'round' },
			paint: {
				'line-color': colors.signal,
				'line-width': rampScaled(6, 4, 10, 10, 13, 18, 17, 34),
				'line-blur': byZoom(6, 4, 10, 10, 13, 18, 17, 34),
				'line-opacity': 0.6
			}
		},
		{
			id: 'road-major',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 7,
			filter: roads('trunk', 'primary'),
			layout: { 'line-join': 'round', 'line-cap': 'round' },
			paint: {
				'line-color': colors.signal,
				'line-width': rampScaled(7, 0.5, 11, 1.2, 13, 1.7, 17, 4),
				'line-opacity': byZoom(7, 0.4, 11, 0.75)
			}
		},
		{
			id: 'road-motorway',
			type: 'line',
			source: TILES,
			'source-layer': 'transportation',
			minzoom: 5,
			filter: roads('motorway'),
			layout: { 'line-join': 'round', 'line-cap': 'round' },
			paint: {
				'line-color': colors.signal,
				'line-width': rampScaled(5, 0.6, 10, 1.5, 13, 2.2, 17, 5),
				'line-opacity': byZoom(5, 0.35, 9, 1)
			}
		},
		{
			id: 'building-plan',
			type: 'fill',
			source: TILES,
			'source-layer': 'building',
			minzoom: 14,
			layout: { visibility: 'none' },
			paint: {
				'fill-color': colors.mass,
				'fill-opacity': byZoom(14, 0, 15.5, 0.6)
			}
		},
		{
			id: 'building-plan-edge',
			type: 'line',
			source: TILES,
			'source-layer': 'building',
			minzoom: 14,
			layout: { visibility: 'none' },
			paint: {
				'line-color': colors.signal,
				'line-width': 0.8,
				'line-opacity': byZoom(14, 0, 16, 0.45)
			}
		},
		{
			id: 'building',
			type: 'fill-extrusion',
			source: TILES,
			'source-layer': 'building',
			minzoom: 14,
			filter: ['!=', ['get', 'hide_3d'], true],
			paint: {
				'fill-extrusion-color': colors.mass,
				'fill-extrusion-roof-color': colors['road-minor'],
				'fill-extrusion-height': ['get', 'render_height'],
				'fill-extrusion-base': ['get', 'render_min_height'],
				'fill-extrusion-opacity': byZoom(14, 0, 15.5, 0.55)
			}
		},
		{
			id: 'building-edge',
			type: 'line',
			source: TILES,
			'source-layer': 'building',
			minzoom: 14,
			paint: {
				'line-color': colors.signal,
				'line-width': 0.7,
				'line-opacity': byZoom(14, 0, 16, 0.25)
			}
		},
		place('place-suburb', 'suburb', 1.4, {
			minzoom: 12,
			font: MEDIUM,
			size: 14,
			color: colors.muted
		}),
		place('place-town', 'town', 2, {
			minzoom: 9,
			font: MEDIUM,
			size: byZoom(9, 13, 11, 16),
			color: colors.text
		}),
		place('place-city', 'city', 3, {
			minzoom: 4,
			font: BOLD,
			size: byZoom(4, 12, 11, 19),
			color: colors.text,
			rank: ['step', ['zoom'], 3, 5, 99]
		}),
		place(COUNTRY_LAYER, 'country', GLOBE_REACH, {
			minzoom: 1,
			font: BOLD,
			size: byZoom(1, 12, 6, 17),
			color: colors.muted,
			maxzoom: 8,
			rank: COUNTRY_RANK
		})
	];
}

/** Grows with the globe: names near its edge would hang into space. */
const GLOBE_REACH: ExpressionSpecification = [
	'interpolate',
	['exponential', 2],
	['zoom'],
	0,
	1.037,
	5,
	2.17
];
/** The names of small countries cover their neighbors until there is room. */
const COUNTRY_RANK: ExpressionSpecification = ['step', ['zoom'], 2, 6, 6];

/** The flat map has no edge to keep the names away from. */
export const countryFilter = (flat: boolean): FilterSpecification =>
	placeFilter('country', flat ? 3 : GLOBE_REACH, COUNTRY_RANK);

const placeFilter = (
	placeClass: string,
	farthest: number | ExpressionSpecification,
	rank?: ExpressionSpecification
): FilterSpecification => [
	'all',
	['==', ['get', 'class'], placeClass],
	['<', ['distance-from-camera'], farthest],
	...(rank ? [['<=', ['get', 'rank'], rank] as ExpressionSpecification] : [])
];

/**
 * Labels shrink with distance on a pitched map. `farthest` (1 is the map center) hides them before
 * they drop below a readable 12px.
 */
function place(
	id: string,
	placeClass: string,
	farthest: number | ExpressionSpecification,
	look: {
		minzoom: number;
		maxzoom?: number;
		font: string;
		size: number | ExpressionSpecification;
		color: string;
		/** Highest rank shown. The largest places have rank 1. */
		rank?: ExpressionSpecification;
	}
): LayerSpecification {
	const isCountry = placeClass === 'country';
	return {
		id,
		type: 'symbol',
		source: TILES,
		'source-layer': 'place',
		minzoom: look.minzoom,
		maxzoom: look.maxzoom ?? 24,
		filter: placeFilter(placeClass, farthest, look.rank),
		layout: {
			// The interface is English, so countries are too. Smaller places keep the name on their signs.
			'text-field': isCountry ? ['coalesce', ['get', 'name_en'], NAME] : NAME,
			'text-font': [look.font],
			'text-size': look.size,
			'text-transform': 'uppercase',
			'text-letter-spacing': 0.15,
			'text-max-width': 9,
			// Little, or a name cannot fit beside the markers in its own center. Towns get it once
			// they are far enough apart not to crowd the view.
			'text-padding':
				placeClass === 'suburb'
					? 12
					: placeClass === 'town'
						? ['interpolate', ['linear'], ['zoom'], 10, 12, 12, 3]
						: 3,
			'symbol-sort-key': ['get', 'rank'],
			// Names step aside for site markers, further where the markers are cluster discs. Countries
			// go sideways only at zooms where just large ones are named, or they end up next door.
			'text-variable-anchor': isCountry
				? [
						'step',
						['zoom'],
						['literal', ['center', 'top', 'bottom']],
						3.5,
						['literal', ANCHORS],
						6,
						['literal', ['center', 'top', 'bottom']]
					]
				: ANCHORS,
			'text-radial-offset': isCountry
				? ['interpolate', ['linear'], ['zoom'], 3, 1.2, 4, 2]
				: ['interpolate', ['linear'], ['zoom'], 4, 2, 5, 2.8, 8, 1.6, 12, 1.2],
			'text-justify': 'auto'
		},
		paint: {
			'text-color': look.color,
			'text-halo-color': colors.ground,
			'text-halo-width': 1.5
		}
	};
}

/** @param options `assetsUrl` is the folder of the glyphs and the coastline, ending in `/`. */
export function buildStyle(options: { tilesUrl: string; assetsUrl: string }): StyleSpecification {
	const otherScripts = [
		{
			url: `${options.assetsUrl}noto-sans-arabic.woff2`,
			'unicode-range': [
				'U+500-8FF',
				'U+10A0-10FF',
				'U+1200-16FF',
				'U+1800-18AF',
				'U+1C50-1CBF',
				'U+1D00-1DFF',
				'U+1F00-1FFF',
				'U+2100-2DFF',
				'U+A4D0-A7FF',
				'U+AB00-ABBF',
				'U+FB00-FDFF',
				'U+FE70-FEFF',
				'U+10000-1FFFF'
			]
		}
	];
	return {
		version: 8,
		projection: { type: 'globe' },
		glyphs: `${options.assetsUrl}glyphs/{fontstack}/{range}.pbf`,
		// Scripts without served glyphs. The file covers Arabic; the rest of the ranges falls through
		// to system fonts, without a failed glyph request per label.
		'font-faces': { [MEDIUM]: otherScripts, [BOLD]: otherScripts },
		sources: {
			[TILES]: { type: 'vector', url: options.tilesUrl },
			[COASTLINE]: { type: 'geojson', data: `${options.assetsUrl}coastline.json` }
		},
		sky: {
			'sky-color': colors.water,
			'horizon-color': colors.ground,
			'fog-color': colors.ground,
			'fog-ground-blend': 0,
			'horizon-fog-blend': 1,
			'sky-horizon-blend': 0.5,
			// It would be drawn over the markers.
			'atmosphere-blend': 0
		},
		light: {
			anchor: 'viewport',
			position: [1.15, 210, 40],
			color: colors.text,
			intensity: 0.4
		},
		layers: layers()
	};
}
