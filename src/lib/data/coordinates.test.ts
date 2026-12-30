import { expect, test } from 'vitest';
import { parseCoordinates } from './coordinates.ts';

test('coordinates are read with commas, spaces or hemispheres', () => {
	expect(parseCoordinates('52.5200, 13.4050')).toEqual({ lat: 52.52, lon: 13.405 });
	expect(parseCoordinates('52.52 13.405')).toEqual({ lat: 52.52, lon: 13.405 });
	expect(parseCoordinates('33.8688S, 151.2093E')).toEqual({ lat: -33.8688, lon: 151.2093 });
	expect(parseCoordinates('40.7128°N, 74.0060°W')).toEqual({ lat: 40.7128, lon: -74.006 });
});

test('places that are not coordinates are left to search', () => {
	expect(parseCoordinates('IAD39')).toBeNull();
	expect(parseCoordinates('52.52')).toBeNull();
	expect(parseCoordinates('95, 13.4')).toBeNull();
	expect(parseCoordinates('52.52, 181')).toBeNull();
	expect(parseCoordinates('')).toBeNull();
	expect(parseCoordinates('52.52, 13.4, 5')).toBeNull();
});
