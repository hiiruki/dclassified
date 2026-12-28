import { expect, test } from 'vitest';
import type { Facility } from '#lib/data/schema.ts';
import { jsonLd } from '#lib/read/json-ld.ts';
import { placeData } from './place.ts';

const claim = <T>(value: T) => [{ value, source: 'https://a.b/', accessed: '2026-12-27' }];
const facility = (precision: Facility['location']['precision'], name = 'DC1') =>
	({
		name: claim(name),
		address: [],
		city: claim('Frankfurt'),
		country: 'DE',
		location: { position: [8.123456789, 50.987654321], precision }
	}) as unknown as Facility;
const URL = 'https://c.d/dc/dc1-1';

test('only an exact place has a position', () => {
	expect(placeData(facility('building'), URL).geo).toMatchObject({
		latitude: 50.98765,
		longitude: 8.12346
	});
	expect(placeData(facility('city'), URL).geo).toBeUndefined();
	expect(placeData(facility('country'), URL).geo).toBeUndefined();
});

test('a name cannot leave the element it is written in', () => {
	const name = '</script><script>alert(1)</script><!--';
	const html = jsonLd(placeData(facility('building', name), URL));
	expect(html.match(/</g)).toHaveLength(2);
	const text = html.slice(html.indexOf('>') + 1, html.lastIndexOf('<'));
	expect(JSON.parse(text).name).toBe(name);
});
