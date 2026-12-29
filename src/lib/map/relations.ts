import type { Feature, FeatureCollection, LineString, Point } from 'geojson';
import type { GeoJSONSourceSpecification, LayerSpecification } from 'maplibre-gl';
import type { Site } from '#lib/data/sites.ts';
import { nearbySites } from '#lib/facility/nearby.ts';
import { colors } from './colors.ts';

export const RELATIONS_SOURCE = 'relations';
export const RELATION_LINE_LAYER = 'relation-line';
export const RELATION_POINT_LAYER = 'relation-point';
export const RELATION_LABEL_LAYER = 'relation-label';

export interface RelationProperties {
	kind: 'line' | 'point';
	/** The site at the other end of the line. */
	id: number;
	relation: string;
	label: string;
}

export const relationsSource: GeoJSONSourceSpecification = {
	type: 'geojson',
	data: { type: 'FeatureCollection', features: [] }
};

export const relationLayers: LayerSpecification[] = [
	{
		id: RELATION_LINE_LAYER,
		type: 'line',
		source: RELATIONS_SOURCE,
		filter: ['==', ['get', 'kind'], 'line'],
		layout: { 'line-join': 'round', 'line-cap': 'round' },
		paint: {
			'line-color': colors.site,
			'line-width': 1.5,
			'line-opacity': 0.8,
			'line-dasharray': [2, 2]
		}
	},
	{
		id: RELATION_POINT_LAYER,
		type: 'circle',
		source: RELATIONS_SOURCE,
		filter: ['==', ['get', 'kind'], 'point'],
		paint: {
			'circle-radius': 4,
			'circle-color': colors.site,
			'circle-stroke-color': colors.ground,
			'circle-stroke-width': 1.5
		}
	},
	{
		id: RELATION_LABEL_LAYER,
		type: 'symbol',
		source: RELATIONS_SOURCE,
		filter: ['==', ['get', 'kind'], 'line'],
		minzoom: 13,
		layout: {
			'symbol-placement': 'line-center',
			'text-field': ['get', 'label'],
			'text-font': ['Sometype Mono Medium'],
			'text-size': 12,
			'text-padding': 4
		},
		paint: {
			'text-color': colors.muted,
			'text-halo-color': colors.ground,
			'text-halo-width': 1.5
		}
	}
];

function label(relation: string, meters: number): string {
	if (relation !== 'nearby') return relation;
	return `${relation} · ${Math.max(1, Math.round(meters))} m`;
}

/** Lines and endpoints from the locked site to its nearest exact neighbours. Vague sites get none. */
export function relationData(
	selected: Site | null,
	sites: Site[]
): {
	collection: FeatureCollection<LineString | Point, RelationProperties>;
	byId: Map<number, Site>;
} {
	const features: Feature<LineString | Point, RelationProperties>[] = [];
	const byId = new Map<number, Site>();
	if (!selected) return { collection: { type: 'FeatureCollection', features }, byId };
	for (const neighbor of nearbySites(sites, selected)) {
		byId.set(neighbor.site.id, neighbor.site);
		const properties = (kind: RelationProperties['kind']): RelationProperties => ({
			kind,
			id: neighbor.site.id,
			relation: neighbor.relation,
			label: label(neighbor.relation, neighbor.meters)
		});
		features.push(
			{
				type: 'Feature',
				geometry: {
					type: 'LineString',
					coordinates: [selected.position, neighbor.site.position]
				},
				properties: properties('line')
			},
			{
				type: 'Feature',
				geometry: { type: 'Point', coordinates: neighbor.site.position },
				properties: properties('point')
			}
		);
	}
	return { collection: { type: 'FeatureCollection', features }, byId };
}
