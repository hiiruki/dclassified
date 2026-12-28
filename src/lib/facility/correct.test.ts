import { expect, test } from 'vitest';
import { correctionUrl, osmEditUrl } from './correct.ts';

test('the editor opens the mapped element', () => {
	expect(osmEditUrl({ refs: ['curated:aws/x', 'osm:way/12', 'osm:node/3'] })).toBe(
		'https://www.openstreetmap.org/edit?way=12'
	);
	expect(osmEditUrl({ refs: ['curated:aws/x'] })).toBeNull();
});

test('a name cannot add fields to the correction form', () => {
	const url = new URL(
		correctionUrl('https://github.com/a/b', 'AT&T #1&site=x', 'https://c.d/dc/1')
	);
	expect(url.pathname).toBe('/a/b/issues/new');
	expect([...url.searchParams]).toEqual([
		['template', 'correction.yml'],
		['title', 'Correction: AT&T #1&site=x'],
		['site', 'https://c.d/dc/1']
	]);
});
