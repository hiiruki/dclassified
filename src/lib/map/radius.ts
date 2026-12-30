import type { FeatureCollection, Polygon } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { Near } from '#lib/state/filter.ts';
import { colors } from './colors.ts';

export const RADIUS_SOURCE = 'radius';
export const RADIUS_LAYER = 'radius-ring';

export const radiusSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

export const radiusLayers: LayerSpecification[] = [
	{
		id: RADIUS_LAYER,
		type: 'line',
		source: RADIUS_SOURCE,
		paint: {
			'line-color': colors.notice,
			'line-width': 1.5,
			'line-opacity': 0.9,
			'line-dasharray': [3, 3]
		}
	}
];

const RAD = Math.PI / 180;
const EARTH_KM = 6371.0088;

/** Polygon ring of a straight-line radius around a point on the sphere. */
export function radiusData(near: Near | null): FeatureCollection<Polygon> {
	if (!near) return { type: 'FeatureCollection', features: [] };
	const lat1 = near.lat * RAD;
	const lon1 = near.lon * RAD;
	const angular = near.km / EARTH_KM;
	const ring: [number, number][] = [];
	for (let i = 0; i <= 96; i++) {
		const bearing = (i / 96) * Math.PI * 2;
		const lat2 = Math.asin(
			Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing)
		);
		const lon2 =
			lon1 +
			Math.atan2(
				Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
				Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2)
			);
		ring.push([Number((lon2 / RAD).toFixed(5)), Number((lat2 / RAD).toFixed(5))]);
	}
	return {
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				properties: {},
				geometry: { type: 'Polygon', coordinates: [ring] }
			}
		]
	};
}
