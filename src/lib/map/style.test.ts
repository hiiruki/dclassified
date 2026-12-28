import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { describe, expect, it } from 'vitest';
import { colors } from './colors.ts';
import { buildStyle, COASTLINE_LAYER, GLOW_LAYERS } from './style.ts';

const OPENMAPTILES = [
	'water',
	'waterway',
	'landcover',
	'landuse',
	'park',
	'boundary',
	'transportation',
	'building',
	'place',
	'water_name',
	'aeroway'
];

const style = buildStyle({
	tilesUrl: 'https://tiles.example/planet',
	assetsUrl: 'https://site.example/map/'
});
const ids = style.layers.map((layer) => layer.id);

/** Every value of a `*-color` property, as the flat list of strings inside it. */
function colorStrings(value: unknown, inColor = false): string[] {
	if (typeof value === 'string') return inColor ? [value] : [];
	if (typeof value !== 'object' || value === null) return [];
	// An array in a style is an expression, and its first entry the operator.
	const children = Array.isArray(value) ? Object.entries(value.slice(1)) : Object.entries(value);
	return children.flatMap(([key, child]) =>
		colorStrings(child, inColor || /(^|-)color$/.test(key))
	);
}

describe('buildStyle', () => {
	it('is a valid style', () => {
		expect(validateStyleMin(style)).toEqual([]);
	});

	it('only reads layers the tile schema has', () => {
		const used = style.layers.flatMap((layer) =>
			'source-layer' in layer ? [layer['source-layer']] : []
		);
		expect(used.length).toBeGreaterThan(0);
		expect(used.filter((name) => !OPENMAPTILES.includes(name as string))).toEqual([]);
	});

	it('takes every color from the tokens and keeps the marker colors out of the map', () => {
		const { lock, site, ...allowed } = colors;
		const used = colorStrings(style);
		expect(used.length).toBeGreaterThan(style.layers.length);
		expect(used.filter((color) => !Object.values(allowed).includes(color))).toEqual([]);
		expect(JSON.stringify(style)).not.toMatch(new RegExp(`${lock}|${site}`, 'i'));
	});

	it('exports ids of layers that exist', () => {
		expect(ids).toEqual(expect.arrayContaining([...GLOW_LAYERS, COASTLINE_LAYER]));
		expect(ids.filter((id) => id.startsWith('glow-'))).toEqual([...GLOW_LAYERS]);
	});
});
