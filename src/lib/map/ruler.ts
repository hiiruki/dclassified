import type { FeatureCollection, LineString, Point } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import { measureLabel, measureResult } from '#lib/state/measure.ts';
import { nearestLng } from './camera.ts';
import { colors } from './colors.ts';
import type { MeasurePoint } from './types.ts';

export const MEASURE_SOURCE = 'measure';
export const MEASURE_LINE_LAYER = 'measure-line';
export const MEASURE_POINT_LAYER = 'measure-point';
export const MEASURE_LABEL_LAYER = 'measure-label';

export const measureSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

export const measureLayers: LayerSpecification[] = [
	{
		id: MEASURE_LINE_LAYER,
		type: 'line',
		source: MEASURE_SOURCE,
		filter: ['==', ['get', 'kind'], 'line'],
		layout: { 'line-join': 'round', 'line-cap': 'round' },
		paint: {
			'line-color': colors.text,
			'line-width': 2,
			'line-dasharray': [4, 3]
		}
	},
	{
		id: MEASURE_LABEL_LAYER,
		type: 'symbol',
		source: MEASURE_SOURCE,
		filter: ['==', ['get', 'kind'], 'label'],
		layout: {
			'text-field': ['get', 'label'],
			'text-font': ['Sometype Mono Medium'],
			'text-size': 12,
			'text-padding': 4,
			'text-anchor': 'bottom',
			'text-offset': [0, -0.8],
			'text-allow-overlap': true,
			'text-ignore-placement': true
		},
		paint: {
			'text-color': colors.text,
			'text-halo-color': colors.ground,
			'text-halo-width': 2
		}
	},
	{
		id: MEASURE_POINT_LAYER,
		type: 'circle',
		source: MEASURE_SOURCE,
		filter: ['==', ['get', 'kind'], 'point'],
		paint: {
			'circle-radius': 5,
			'circle-color': colors.text,
			'circle-stroke-color': colors.ground,
			'circle-stroke-width': 2,
			'circle-pitch-alignment': 'viewport',
			'circle-pitch-scale': 'viewport'
		}
	}
];

export function rulerData(
	points: MeasurePoint[]
): FeatureCollection<LineString | Point, { kind: 'line' | 'point' | 'label'; label?: string }> {
	const features: FeatureCollection<
		LineString | Point,
		{ kind: 'line' | 'point' | 'label'; label?: string }
	>['features'] = [];
	for (const point of points) {
		features.push({
			type: 'Feature',
			geometry: { type: 'Point', coordinates: [point.lon, point.lat] },
			properties: { kind: 'point' }
		});
	}
	const [from, to] = points;
	if (from && to) {
		const label = measureLabel(measureResult(from, to));
		// Across the antimeridian, not the long way around.
		const end = nearestLng(to.lon, from.lon);
		features.push({
			type: 'Feature',
			geometry: {
				type: 'LineString',
				coordinates: [
					[from.lon, from.lat],
					[end, to.lat]
				]
			},
			properties: { kind: 'line', label }
		});
		features.push({
			type: 'Feature',
			geometry: {
				type: 'Point',
				coordinates: [(from.lon + end) / 2, (from.lat + to.lat) / 2]
			},
			properties: { kind: 'label', label }
		});
	}
	return { type: 'FeatureCollection', features };
}
