import { expect, test } from 'vitest';
import type { Dataset, Site } from '#lib/data/sites.ts';
import { NO_FILTER } from './filter.ts';
import { linkTo, resolveLink } from './link.ts';

const site = (id: number): Site => ({
	...{ id, name: null, operator: 'Equinix', city: null, country: 'SG' },
	...{ status: 'operating', precision: 'building', position: [103.8, 1.3] }
});
const dataset: Dataset = {
	sites: [site(1), site(2)],
	retired: new Map([
		[7, { mergedInto: 2, date: '2026-12-27' }],
		[8, { mergedInto: null, date: '2026-12-27' }]
	])
};
const resolve = (lock: number | null, filter = {}) =>
	resolveLink(dataset, { lock, filter: { ...NO_FILTER, ...filter } });

test('an old link follows a merged site', () => {
	expect(resolve(1).site?.id).toBe(1);
	expect(resolve(7)).toMatchObject({ site: { id: 2 }, problem: null });
});

test('a link that leads nowhere says why', () => {
	expect(resolve(8)).toMatchObject({
		site: null,
		problem: { headline: 'Site no longer listed.', detail: expect.stringContaining('2026-12-27') }
	});
	expect(resolve(9).problem?.headline).toBe('Site not found.');
	expect(resolve(null)).toEqual({ filter: NO_FILTER, site: null, problem: null });
});

test('a filter nobody could undo is dropped, and the page can say so', () => {
	const filter = { operator: 'Gone Inc.', country: 'SG', status: ['planned'] };
	expect(resolve(null, filter)).toEqual({
		filter: { ...NO_FILTER, country: 'SG', status: ['planned'] },
		site: null,
		problem: { headline: 'Filter not applied.', detail: expect.stringContaining('Gone Inc.') }
	});
	expect(resolve(null, { country: 'XX' }).problem?.detail).toContain('country “XX”');
});

test('another page gets the state without the camera', () => {
	expect(linkTo('/list', {})).toBe('/list');
	expect(linkTo('/list', { lock: 7, filter: { ...NO_FILTER, country: 'SG' } })).toBe(
		'/list#lock=7&country=SG'
	);
	expect(linkTo('/list', { camera: '3/50/10', flat: true })).toBe('/list#map=3/50/10&flat=1');
});
