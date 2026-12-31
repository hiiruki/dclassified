import { expect, test } from 'vitest';
import type { Facility } from '../src/lib/data/schema.ts';
import { cleanFactClaims } from './clean.ts';

function facility(capacityMw: { value: number; source: string; accessed: string }[]): Facility {
	return { capacityMw } as unknown as Facility;
}

test('keeps the most trusted claim and drops conflicting directory claims', () => {
	const claims = [
		{ value: 5, source: 'https://www.maincubes.com/ams01/', accessed: '2026-12-31' },
		{ value: 4.7, source: 'https://www.datacentermap.com/x/', accessed: '2026-12-29' },
		{ value: 4, source: 'https://datacentreinfo.com/x/', accessed: '2026-12-29' }
	];
	const site = facility(claims);
	expect(cleanFactClaims([site])).toBe(2);
	expect(site.capacityMw).toEqual([claims[0]]);
});

test('keeps a single claim and ignores fields without claims', () => {
	const claims = [
		{ value: 1.2, source: 'https://www.datacentermap.com/x/', accessed: '2026-12-29' }
	];
	const site = { pue: claims } as unknown as Facility;
	expect(cleanFactClaims([site])).toBe(0);
	expect(site.pue).toEqual(claims);
});
