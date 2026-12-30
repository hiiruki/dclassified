import type { FeatureCollection, Point } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { Site } from '#lib/data/sites.ts';
import { colors } from './colors.ts';

export const HEATMAP_SOURCE = 'heatmap';
export const HEATMAP_LAYER = 'site-heatmap';

export const heatmapSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

function translucent(hex: string, alpha: number): string {
	const value = Number.parseInt(hex.slice(1), 16);
	const red = (value >> 16) & 255;
	const green = (value >> 8) & 255;
	const blue = value & 255;
	return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export const heatmapLayers: LayerSpecification[] = [
	{
		id: HEATMAP_LAYER,
		type: 'heatmap',
		source: HEATMAP_SOURCE,
		maxzoom: 15,
		paint: {
			'heatmap-weight': 1,
			'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 0, 0.8, 15, 1.8],
			'heatmap-color': [
				'interpolate',
				['linear'],
				['heatmap-density'],
				0,
				translucent(colors.signal, 0),
				0.2,
				translucent(colors.signal, 0.35),
				0.5,
				translucent(colors.notice, 0.55),
				0.8,
				translucent(colors.fault, 0.75),
				1,
				translucent(colors.fault, 0.9)
			],
			'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 0, 8, 5, 14, 10, 22, 15, 28],
			'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 13, 0.72, 15, 0]
		}
	}
];

/** One point for every shown site; the heatmap layer turns their density into colour. */
export function heatmapData(sites: Site[]): FeatureCollection<Point> {
	return {
		type: 'FeatureCollection',
		features: sites.map((site) => ({
			type: 'Feature',
			geometry: { type: 'Point', coordinates: site.position },
			properties: {}
		}))
	};
}
