import { expect, test } from 'vitest';
import { createCountryLocator, type NaturalEarth } from './country.ts';
import countries from './fixtures/countries.json' with { type: 'json' };

const locate = createCountryLocator(countries as unknown as NaturalEarth);

test.each([
	['Hong Kong', 114.17, 22.32, 'HK'],
	['Singapore', 103.85, 1.32, 'SG'],
	['Jersey', -2.12, 49.2, 'JE'],
	['Corsica, France without its own ISO_A2', 9.1, 42.1, 'FR'],
	['Reunion, not France', 55.45, -20.9, 'RE'],
	['Guadeloupe, not France', -61.7, 16.1, 'GP'],
	['Norway', 5.25, 59.3, 'NO'],
	['Svalbard, not Norway', 11.9, 78.9, 'SJ'],
	['Kosovo, which ISO_A2 leaves out', 21.16, 42.66, 'XK'],
	['Northern Cyprus, which has no code', 33.36, 35.25, 'CY'],
	['just off the coast of Singapore', 103.85, 1.2, 'SG'],
	['open ocean', -30, 0, null]
])('%s', (_, lon, lat, country) => {
	expect(locate([lon, lat])).toBe(country);
});

test('a tagged country settles a point at a drawn border, and only there', () => {
	expect(locate([21.2985922, 42.1498292], 'XK')).toBe('XK');
	expect(locate([103.85, 1.32], 'XK')).toBe('SG');
});
