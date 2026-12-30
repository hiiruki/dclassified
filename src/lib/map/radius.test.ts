import { expect, test } from 'vitest';
import { radiusData, radiusLayers } from './radius.ts';

test('radius ring is a closed polygon around the point', () => {
	const data = radiusData({ lat: 52.52, lon: 13.405, km: 10 });
	expect(data.features).toHaveLength(1);
	const ring = data.features[0]?.geometry.coordinates[0] ?? [];
	expect(ring.length).toBe(97);
	expect(ring[0]).toEqual(ring.at(-1));
	expect(ring.some((point) => (point[0] ?? 0) > 13.3 && (point[1] ?? 0) > 52.6)).toBe(true);
	expect(radiusData(null).features).toEqual([]);
	expect(radiusLayers[0]?.type).toBe('line');
});
