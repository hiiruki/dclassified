import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { heatmapData, heatmapLayers } from './heatmap.ts';

const site = (id: number, position: [number, number]): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'address',
	position
});

test('heatmap has a point for every shown site', () => {
	const data = heatmapData([site(1, [13.4, 52.5]), site(2, [-77.5, 39])]);
	expect(data.features).toHaveLength(2);
	expect(data.features[0]?.geometry).toEqual({ type: 'Point', coordinates: [13.4, 52.5] });
	expect(data.features[1]?.geometry).toEqual({ type: 'Point', coordinates: [-77.5, 39] });
	expect(heatmapData([]).features).toEqual([]);
	expect(heatmapLayers[0]?.type).toBe('heatmap');
});
