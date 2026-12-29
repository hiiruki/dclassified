import type { Feature, FeatureCollection, Point } from 'geojson';
import type {
	ExpressionSpecification,
	GeoJSONSourceSpecification,
	LayerSpecification,
	SymbolLayerSpecification
} from 'maplibre-gl';
import { PRECISIONS, type Precision, STATUSES, type Status } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import { colors } from './colors.ts';

export const SITES_SOURCE = 'sites';
export const CLUSTER_LAYER = 'site-cluster';
export const MARKER_LAYER = 'site-marker';

export interface MarkerProperties {
	/** Only a marker that stands for one site has a name. */
	name: string | null;
	precision: Precision;
	status: Status;
	/** Sites this marker stands for. */
	count: number;
	/** Known capacity of the sites, in MW. */
	capacity: number;
	/** How many of them publish a capacity. */
	knownCapacity: number;
}
type Marker = Feature<Point, MarkerProperties> & { id: number };
export interface Markers {
	collection: FeatureCollection<Point, MarkerProperties> & { features: Marker[] };
	/** Marker and sites of a point, by feature ID: that of its first site. */
	points: Map<number, { marker: Marker; sites: Site[] }>;
	/** The marker at the position of a site, which may be drawn for other sites only. */
	at(site: Site): Marker | undefined;
}

const MAX_NAME = 48;

export const isArea = (precision: Precision): precision is 'city' | 'country' =>
	precision === 'city' || precision === 'country';

/** One site as it is drawn, whatever it shares its point with. */
export function siteProperties({ name, precision, status, capacityMw }: Site): MarkerProperties {
	return {
		name: name && name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1).trimEnd()}…` : name,
		precision,
		status,
		count: 1,
		capacity: capacityMw ?? 0,
		knownCapacity: capacityMw == null ? 0 : 1
	};
}

export function siteMarkers(sites: Site[]): Markers {
	const features: Marker[] = [];
	const points: Markers['points'] = new Map();
	const shared = new Map<string, Marker>();

	for (const site of sites) {
		const { precision, status, position } = site;
		const key = position.join();
		const existing = shared.get(key);
		if (existing) {
			const group = existing.properties;
			group.count++;
			group.capacity += site.capacityMw ?? 0;
			group.knownCapacity += site.capacityMw == null ? 0 : 1;
			points.get(existing.id)?.sites.push(site);
			group.name = null;
			// One marker speaks for all: the vaguest location, the most advanced status.
			if (PRECISIONS.indexOf(precision) > PRECISIONS.indexOf(group.precision)) {
				group.precision = precision;
			}
			if (STATUSES.indexOf(status) < STATUSES.indexOf(group.status)) group.status = status;
			continue;
		}
		const feature: Marker = {
			type: 'Feature',
			id: site.id,
			geometry: { type: 'Point', coordinates: position },
			properties: siteProperties(site)
		};
		features.push(feature);
		points.set(site.id, { marker: feature, sites: [site] });
		shared.set(key, feature);
	}
	return {
		collection: { type: 'FeatureCollection', features },
		points,
		at: ({ position }) => shared.get(position.join())
	};
}

export const sitesSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] },
	cluster: true,
	clusterMaxZoom: 4,
	clusterRadius: 64,
	clusterProperties: {
		count: ['+', ['get', 'count']],
		capacity: ['+', ['get', 'capacity']],
		knownCapacity: ['+', ['get', 'knownCapacity']]
	}
};

/** Core and ring width in pixels per size step. */
const SIZES = [
	{ core: 4, ring: 8 },
	{ core: 6, ring: 10 },
	{ core: 8, ring: 14 },
	{ core: 10, ring: 18 }
] as const;
/** Ring width of a marker with a number in it */
const GROUP_WIDTH = { building: 25, address: 25, city: 26, country: 32 } as const;
const GROUP_CORE = 19;

const COUNT: ExpressionSpecification = ['get', 'count'];
const COUNT_TEXT: ExpressionSpecification = ['number-format', COUNT, { locale: 'en' }];
const CAPACITY_TEXT: ExpressionSpecification = [
	'case',
	['>', ['get', 'knownCapacity'], 0],
	[
		'concat',
		['number-format', ['get', 'capacity'], { locale: 'en', 'max-fraction-digits': 1 }],
		' MW'
	],
	COUNT_TEXT
];
const IS_GROUP: ExpressionSpecification = ['>', COUNT, 1];
/** The number on a cluster: sites, or known capacity when the visitor asks for MW. */
export const clusterLabel = (byCapacity: boolean): ExpressionSpecification =>
	byCapacity ? CAPACITY_TEXT : COUNT_TEXT;

const image = (size: number): ExpressionSpecification => [
	'concat',
	['get', 'precision'],
	'-',
	['get', 'status'],
	'-',
	['case', IS_GROUP, 'group', String(size)]
];

/** Of the number of a group, which stands on the filled core of an exact and operating one. */
const COLOR: ExpressionSpecification = [
	'case',
	['!=', ['get', 'status'], 'operating'],
	colors.notice,
	['match', ['get', 'precision'], ['building', 'address'], true, false],
	colors.ground,
	colors.site
];

/** How a marker is drawn, for every source that holds markers. */
export const markerLook = {
	layout: {
		'icon-image': ['step', ['zoom'], image(0), 8, image(1), 13, image(2), 15, image(3)],
		'icon-allow-overlap': true,
		'text-field': ['case', IS_GROUP, COUNT_TEXT, ''],
		'text-font': ['Sometype Mono Bold'],
		'text-size': 12,
		'text-allow-overlap': true,
		// Groups on top, then the few sites that are not operating yet.
		'symbol-sort-key': ['+', COUNT, ['match', ['get', 'status'], 'operating', 0, 0.5]]
	},
	paint: { 'text-color': COLOR }
} satisfies Pick<SymbolLayerSpecification, 'layout' | 'paint'>;

/**
 * Later layers are drawn above earlier ones and claim their space first: markers always show, and
 * site and place names keep clear of them.
 */
export const siteLayers: LayerSpecification[] = [
	{
		id: 'site-name',
		type: 'symbol',
		source: SITES_SOURCE,
		minzoom: 12,
		filter: [
			'all',
			['!', ['has', 'point_count']],
			['!=', ['get', 'name'], null],
			// Text shrinks with distance: past this it would be smaller than 12px.
			['<', ['distance-from-camera'], 1.4]
		],
		layout: {
			'text-field': ['get', 'name'],
			'text-font': ['Sometype Mono Medium'],
			'text-size': 14,
			'text-max-width': 16,
			'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
			'text-radial-offset': 1.1,
			'text-justify': 'auto',
			'text-padding': 4
		},
		paint: {
			'text-color': colors.site,
			// The selected site carries a name of its own, see `lock.ts`.
			'text-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0, 1],
			'text-halo-color': colors.ground,
			'text-halo-width': 1.5
		}
	},
	{
		id: MARKER_LAYER,
		type: 'symbol',
		source: SITES_SOURCE,
		filter: ['!', ['has', 'point_count']],
		...markerLook
	},
	{
		id: CLUSTER_LAYER,
		type: 'symbol',
		source: SITES_SOURCE,
		filter: ['has', 'point_count'],
		layout: {
			'icon-image': [
				'step',
				COUNT,
				'cluster-22',
				10,
				'cluster-28',
				100,
				'cluster-36',
				1000,
				'cluster-52'
			],
			'icon-allow-overlap': true,
			'text-field': clusterLabel(false),
			'text-font': ['Sometype Mono Bold'],
			'text-size': ['step', COUNT, 12, 100, 13, 1000, 14],
			'text-allow-overlap': true,
			// Sorting also draws each number right above its own disc.
			'symbol-sort-key': COUNT
		},
		paint: { 'text-color': colors.ground }
	}
];

/** Draws the image an `icon-image` above asks for. Null for a name that is not one of ours. */
export function drawMarker(id: string, pixelRatio: number): ImageData | null {
	const [kind, detail, step] = id.split('-');
	if (kind === 'cluster') {
		const width = Number(detail);
		return draw(width, pixelRatio, (c) => {
			c.fillStyle = colors.ground;
			circle(c, width);
			c.fill();
			c.fillStyle = colors.site;
			circle(c, width - 3);
			c.fill();
		});
	}
	const precision = PRECISIONS.find((value) => value === kind);
	const status = STATUSES.find((value) => value === detail);
	if (!precision || !status || !step) return null;

	const group = step === 'group';
	const size = group
		? { core: GROUP_CORE, ring: GROUP_WIDTH[precision] }
		: (SIZES[Number(step)] ?? SIZES[3]);
	const outline = precision === 'building' ? square : circle;
	const area = isArea(precision);
	let ring: number = size.ring;
	if (area && !group) ring += precision === 'city' ? 2 : 7;

	return draw(ring + 2, pixelRatio, (c) => {
		c.fillStyle = colors.ground;
		outline(c, ring + 2);
		c.globalAlpha = !area ? 1 : group ? 0.9 : 0.7;
		c.fill();
		c.globalAlpha = 1;

		const color = status === 'operating' ? colors.site : colors.notice;
		c.strokeStyle = color;
		c.fillStyle = color;
		c.lineWidth = area ? 1.5 : 1;
		if (area) {
			const dash = (Math.PI * (ring - 1.5)) / (precision === 'city' ? 8 : 10);
			c.setLineDash([dash * 0.62, dash * 0.38]);
		}
		outline(c, ring - c.lineWidth);
		c.stroke();
		c.setLineDash([]);

		if (area && (group || status === 'operating')) return;
		if (status === 'operating') {
			outline(c, size.core);
			c.fill();
			return;
		}
		// Filled by how much of it exists: half for construction, not at all for planned.
		c.lineWidth = group ? 1.5 : 1;
		outline(c, size.core - c.lineWidth);
		c.stroke();
		// A number would not be readable on half a fill.
		if (status === 'construction' && !group) {
			c.clip();
			c.fillRect(-ring, 0, ring * 2, ring);
		}
	});
}

type Shape = (c: CanvasRenderingContext2D, width: number) => void;

const circle: Shape = (c, width) => {
	c.beginPath();
	c.arc(0, 0, width / 2, 0, Math.PI * 2);
};
const square: Shape = (c, width) => {
	c.beginPath();
	c.rect(-width / 2, -width / 2, width, width);
};

function draw(
	width: number,
	pixelRatio: number,
	paint: (c: CanvasRenderingContext2D) => void
): ImageData {
	const canvas = document.createElement('canvas');
	canvas.width = canvas.height = width * pixelRatio;
	const c = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
	c.scale(pixelRatio, pixelRatio);
	c.translate(width / 2, width / 2);
	paint(c);
	return c.getImageData(0, 0, canvas.width, canvas.height);
}
