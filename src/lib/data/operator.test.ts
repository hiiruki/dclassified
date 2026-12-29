import { expect, test } from 'vitest';
import type { Facility } from '#lib/data/schema.ts';
import { operatorSlug, operatorSummaries } from './operator.ts';

const source = { source: 'https://example.com/listing', accessed: '2026-12-29' };
const facility = (id: number, rest: Partial<Facility> = {}): Facility => ({
	id,
	slug: `site-${id}`,
	kind: 'site',
	name: [{ value: `Site ${id}`, ...source }],
	operator: [{ value: 'Equinix', ...source }],
	operatorQid: null,
	address: [],
	city: [],
	country: 'NO',
	status: [{ value: 'operating', ...source }],
	capacityMw: [],
	website: [],
	location: { position: [10.75, 59.91], precision: 'address', ...source },
	footprint: null,
	refs: [`osm:node/${id}`],
	checked: '2026-12-29',
	removed: null,
	...rest
});

test('operator slugs are stable and ASCII-only', () => {
	expect(operatorSlug('Equinix, Inc.')).toBe('equinix-inc');
	expect(operatorSlug('ООО «ДатаПорт»')).toMatch(/^operator-[0-9a-f]+$/);
	expect(operatorSlug('ООО «ДатаПорт»')).toBe(operatorSlug('ООО «ДатаПорт»'));
});

test('only operators with at least two sites get a page, and known capacity sums', () => {
	const sites = [
		facility(1, { capacityMw: [{ value: 4.5, ...source }] }),
		facility(2, { country: 'SE', capacityMw: [{ value: 5.5, ...source }] }),
		facility(3, { operator: [{ value: 'One Site Co', ...source }] })
	];
	const shown = new Map([
		[1, 'Equinix'],
		[2, 'Equinix'],
		[3, 'One Site Co']
	]);
	const summaries = operatorSummaries(sites, shown);
	expect([...summaries.keys()]).toEqual(['equinix']);
	const equinix = summaries.get('equinix');
	expect(equinix?.sites).toHaveLength(2);
	expect(equinix?.countries.size).toBe(2);
	expect(equinix?.capacityMw).toBe(10);
	expect(equinix?.capacitySites).toBe(2);
});
