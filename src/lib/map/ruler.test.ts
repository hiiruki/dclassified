import { expect, test } from 'vitest';
import { formatMeasure, measureLabel, measureResult, parseMeasure } from '#lib/state/measure.ts';
import { rulerData } from './ruler.ts';

const a = { lat: 0, lon: 0 };
const b = { lat: 1, lon: 0 };

test('ruler measures straight-line metres and bearing', () => {
	const result = measureResult(a, b);
	expect(result.meters).toBeGreaterThan(110_000);
	expect(result.meters).toBeLessThan(112_000);
	expect(result.bearing).toBeCloseTo(0, 4);
	expect(measureLabel(result)).toBe('straight line · 111 km · bearing 0°');

	const east = measureResult(a, { lat: 0, lon: 1 });
	expect(east.bearing).toBeCloseTo(90, 4);
	expect(measureLabel({ meters: 420, bearing: 270 })).toBe('straight line · 420 m · bearing 270°');
});

test('ruler data has points and one labelled line', () => {
	const data = rulerData([a, b]);
	expect(data.features.filter(({ properties }) => properties?.kind === 'point')).toHaveLength(2);
	const line = data.features.find(({ properties }) => properties?.kind === 'line');
	expect(line?.geometry.type).toBe('LineString');
	expect(line?.properties?.label).toContain('straight line');
	const label = data.features.find(({ properties }) => properties?.kind === 'label');
	expect(label?.geometry.type).toBe('Point');
	expect(label?.properties?.label).toBe(line?.properties?.label);
	expect(rulerData([a]).features).toHaveLength(1);
	expect(rulerData([]).features).toEqual([]);
});

test('the line crosses the antimeridian instead of the whole map', () => {
	const data = rulerData([
		{ lat: 0, lon: 170 },
		{ lat: 0, lon: -170 }
	]);
	const of = (kind: string) =>
		data.features.find(({ properties }) => properties?.kind === kind)?.geometry.coordinates;
	expect(of('line')).toEqual([
		[170, 0],
		[190, 0]
	]);
	expect(of('label')).toEqual([180, 0]);
});

test('measure URL state round-trips and rejects bad values', () => {
	const line: [typeof a, typeof b] = [a, b];
	expect(parseMeasure(formatMeasure(line))).toEqual(line);
	expect(parseMeasure(null)).toBeNull();
	expect(parseMeasure('1,2')).toBeNull();
	expect(parseMeasure('1,2;3,999')).toBeNull();
	expect(parseMeasure('NaN,2;3,4')).toBeNull();
});
