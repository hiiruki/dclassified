import type { FeatureCollection, Polygon } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { Site } from '#lib/data/sites.ts';
import { colors } from './colors.ts';
import type { CoverageMetric } from './types.ts';

export const COVERAGE_SOURCE = 'coverage';
export const COVERAGE_LAYER = 'coverage-grid';

export interface CoverageProperties {
	total: number;
	known: number;
	/** Share of sites in this cell that publish the chosen fact, 0 to 1. */
	coverage: number;
}

export const COVERAGE_LABEL: Record<CoverageMetric, string> = {
	capacity: 'known capacity',
	pue: 'known PUE',
	year: 'known year built'
};

export const coverageSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

export const coverageLayers: LayerSpecification[] = [
	{
		id: COVERAGE_LAYER,
		type: 'fill',
		source: COVERAGE_SOURCE,
		paint: {
			'fill-color': ['case', ['==', ['get', 'known'], 0], colors.muted, colors.signal],
			'fill-opacity': [
				'case',
				['==', ['get', 'known'], 0],
				0.12,
				['interpolate', ['linear'], ['get', 'coverage'], 0, 0.1, 1, 0.45]
			],
			'fill-outline-color': colors.line
		}
	}
];

const MAX_CELLS = 2500;

function cellDegrees(zoom: number): number {
	if (zoom >= 13) return 0.02;
	if (zoom >= 10) return 0.05;
	if (zoom >= 7) return 0.25;
	if (zoom >= 5) return 1;
	if (zoom >= 3) return 2;
	return 5;
}

function hasValue(site: Site, metric: CoverageMetric): boolean {
	if (metric === 'capacity') return site.capacityMw != null;
	if (metric === 'pue') return site.pue != null;
	return site.yearBuilt != null;
}

/**
 * Grid cells of the shown sites, coloured by the share that publish one fact. Cells with sites but
 * no value stay in the collection with `known: 0`, so the layer says no data instead of zero.
 */
export function coverageData(
	sites: Site[],
	metric: CoverageMetric,
	zoom: number
): FeatureCollection<Polygon, CoverageProperties> {
	const collect = (size: number) => {
		const cells = new Map<string, { total: number; known: number }>();
		for (const site of sites) {
			const [lon, lat] = site.position;
			const key = `${Math.floor(lon / size)},${Math.floor(lat / size)}`;
			const cell = cells.get(key) ?? { total: 0, known: 0 };
			cell.total++;
			if (hasValue(site, metric)) cell.known++;
			cells.set(key, cell);
		}
		return cells;
	};

	let size = cellDegrees(zoom);
	let cells = collect(size);
	while (cells.size > MAX_CELLS && size < 60) {
		size *= 2;
		cells = collect(size);
	}

	const features: FeatureCollection<Polygon, CoverageProperties>['features'] = [];
	for (const [key, cell] of cells) {
		const [xs, ys] = key.split(',');
		const x = Number(xs);
		const y = Number(ys);
		const west = Math.max(-180, x * size);
		const east = Math.min(180, (x + 1) * size);
		const south = Math.max(-85, y * size);
		const north = Math.min(85, (y + 1) * size);
		if (east <= west || north <= south) continue;
		features.push({
			type: 'Feature',
			geometry: {
				type: 'Polygon',
				coordinates: [
					[
						[west, south],
						[east, south],
						[east, north],
						[west, north],
						[west, south]
					]
				]
			},
			properties: {
				total: cell.total,
				known: cell.known,
				coverage: cell.total === 0 ? 0 : cell.known / cell.total
			}
		});
	}
	return { type: 'FeatureCollection', features };
}
