import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { relationData } from './relations.ts';

const place = (id: number, position: [number, number], rest: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: null,
	city: null,
	country: 'DE',
	status: 'operating',
	precision: 'building',
	position,
	...rest
});

test('one line and one endpoint per nearby site, with a precision label', () => {
	const target = place(1, [0, 0]);
	const near = place(2, [0.0002, 0]);
	const far = place(3, [0.004, 0]);
	const { collection, byId } = relationData(target, [target, near, far]);
	expect(collection.features).toHaveLength(4);
	expect([...byId.keys()]).toEqual([2, 3]);
	const line = collection.features.find(({ geometry }) => geometry.type === 'LineString');
	expect(line?.properties).toMatchObject({ kind: 'line', id: 2, relation: 'within 30 m' });
	expect(line?.properties?.label).toBe('within 30 m');
	const point = collection.features.find(
		({ geometry, properties }) => geometry.type === 'Point' && properties?.id === 3
	);
	expect(point?.properties?.label).toMatch(/^nearby · \d+ m$/);
});

test('no relation lines for a city or country marker', () => {
	const target = place(1, [0, 0], { precision: 'city' });
	expect(relationData(target, [target, place(2, [0.0002, 0])]).collection.features).toEqual([]);
	expect(relationData(null, []).collection.features).toEqual([]);
});
