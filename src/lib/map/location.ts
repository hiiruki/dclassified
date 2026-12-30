import type { FeatureCollection, Point } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import { colors } from './colors.ts';

export const LOCATION_SOURCE = 'my-location';
export const LOCATION_RING_LAYER = 'my-location-ring';
export const LOCATION_DOT_LAYER = 'my-location-dot';
export const LOCATION_LABEL_LAYER = 'my-location-label';

export const locationSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

/** A white dot with a cyan ring and a word, unlike a site or a selected target. */
export const locationLayers: LayerSpecification[] = [
	{
		id: LOCATION_RING_LAYER,
		type: 'circle',
		source: LOCATION_SOURCE,
		paint: {
			'circle-radius': 13,
			'circle-color': colors.signal,
			'circle-opacity': 0.16,
			'circle-stroke-color': colors.signal,
			'circle-stroke-opacity': 0.75,
			'circle-stroke-width': 1.5,
			'circle-pitch-alignment': 'viewport',
			'circle-pitch-scale': 'viewport'
		}
	},
	{
		id: LOCATION_DOT_LAYER,
		type: 'circle',
		source: LOCATION_SOURCE,
		paint: {
			'circle-radius': 5.5,
			'circle-color': colors.text,
			'circle-stroke-color': colors.ground,
			'circle-stroke-width': 2,
			'circle-pitch-alignment': 'viewport',
			'circle-pitch-scale': 'viewport'
		}
	},
	{
		id: LOCATION_LABEL_LAYER,
		type: 'symbol',
		source: LOCATION_SOURCE,
		layout: {
			'text-field': 'You',
			'text-font': ['Sometype Mono Bold'],
			'text-size': 12,
			'text-anchor': 'top',
			'text-offset': [0, 1.1],
			'text-allow-overlap': true
		},
		paint: {
			'text-color': colors.text,
			'text-halo-color': colors.ground,
			'text-halo-width': 1.5
		}
	}
];

/** One point, or none. The position never leaves the map canvas. */
export function locationData(
	position: { lon: number; lat: number } | null
): FeatureCollection<Point> {
	return {
		type: 'FeatureCollection',
		features: position
			? [
					{
						type: 'Feature',
						geometry: { type: 'Point', coordinates: [position.lon, position.lat] },
						properties: {}
					}
				]
			: []
	};
}
