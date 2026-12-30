import type { FeatureCollection, Point } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { Site } from '#lib/data/sites.ts';
import { colors } from './colors.ts';

export const CAPACITY_SOURCE = 'capacity';
export const CAPACITY_LAYER = 'published-capacity';

export interface CapacityProperties {
	mw: number;
}

export const capacitySource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

/** Graduated circles for published capacity. Missing values are left out, never drawn as zero. */
export const capacityLayers: LayerSpecification[] = [
	{
		id: CAPACITY_LAYER,
		type: 'circle',
		source: CAPACITY_SOURCE,
		paint: {
			'circle-color': colors.signal,
			'circle-opacity': 0.16,
			'circle-stroke-color': colors.signal,
			'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 8, 1, 14, 1.5],
			'circle-stroke-opacity': 0.85,
			'circle-radius': [
				'interpolate',
				['linear'],
				['get', 'mw'],
				1,
				3,
				10,
				5,
				100,
				9,
				1000,
				13,
				10000,
				18
			]
		}
	}
];

export function capacityData(sites: Site[]): FeatureCollection<Point, CapacityProperties> {
	return {
		type: 'FeatureCollection',
		features: sites.flatMap((site) => {
			const mw = site.capacityMw;
			if (mw == null || mw <= 0) return [];
			return [
				{
					type: 'Feature' as const,
					id: site.id,
					geometry: { type: 'Point' as const, coordinates: site.position },
					properties: { mw }
				}
			];
		})
	};
}
