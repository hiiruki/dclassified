import { distanceMeters, formatMeters } from '#lib/facility/nearby.ts';
import type { MeasurePoint, MeasureResult } from '#lib/map/types.ts';
import { hashParams, replaceHash } from './hash.ts';

export type MeasureLine = [MeasurePoint, MeasurePoint];

const round = (value: number) => Number(value.toFixed(5));

function bearingDegrees(a: MeasurePoint, b: MeasurePoint): number {
	const lon1 = (a.lon * Math.PI) / 180;
	const lat1 = (a.lat * Math.PI) / 180;
	const lon2 = (b.lon * Math.PI) / 180;
	const lat2 = (b.lat * Math.PI) / 180;
	const dLon = lon2 - lon1;
	const y = Math.sin(dLon) * Math.cos(lat2);
	const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
	return (Math.atan2(y, x) * 180) / Math.PI;
}

export function measureResult(a: MeasurePoint, b: MeasurePoint): MeasureResult {
	return {
		points: [a, b],
		meters: distanceMeters([a.lon, a.lat], [b.lon, b.lat]),
		bearing: bearingDegrees(a, b)
	};
}

export function measureLabel({
	meters,
	bearing
}: Pick<MeasureResult, 'meters' | 'bearing'>): string {
	const heading = ((Math.round(bearing) % 360) + 360) % 360;
	return `straight line · ${formatMeters(meters)} · bearing ${heading}°`;
}

/** `lat,lon;lat,lon`, in the same latitude-first order as the camera. */
export function formatMeasure([from, to]: MeasureLine): string {
	return `${round(from.lat)},${round(from.lon)};${round(to.lat)},${round(to.lon)}`;
}

export function parseMeasure(value: string | null): MeasureLine | null {
	if (!value) return null;
	const pairs = value.split(';').map((pair) => pair.split(',').map(Number));
	if (pairs.length !== 2) return null;
	const [a, b] = pairs;
	if (!a || !b || a.length !== 2 || b.length !== 2) return null;
	const [lat1, lon1, lat2, lon2] = [a[0], a[1], b[0], b[1]];
	const valid =
		[lat1, lon1, lat2, lon2].every(Number.isFinite) &&
		Math.abs(lat1 as number) <= 90 &&
		Math.abs(lat2 as number) <= 90 &&
		Math.abs(lon1 as number) <= 180 &&
		Math.abs(lon2 as number) <= 180;
	if (!valid) return null;
	return [
		{ lat: lat1 as number, lon: lon1 as number },
		{ lat: lat2 as number, lon: lon2 as number }
	];
}

export const readMeasure = (hash?: string): MeasureLine | null =>
	parseMeasure(hashParams(hash).get('measure'));

export function writeMeasure(line: MeasureLine | null): void {
	const params = hashParams();
	if (line) params.set('measure', formatMeasure(line));
	else params.delete('measure');
	replaceHash(params);
}
