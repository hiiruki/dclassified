import { expect, test } from 'vitest';
import { cityPages, citySlug } from './city.ts';

test('city slugs are lowercase ASCII words', () => {
	expect(citySlug('Frankfurt am Main')).toBe('frankfurt-am-main');
	expect(citySlug('São Paulo')).toBe('sao-paulo');
	expect(citySlug('Saint-Denis')).toBe('saint-denis');
	expect(citySlug('  ')).toBe('city');
});

test('city pages carry coverage and largest capacities from the dataset', async () => {
	const pages = await cityPages();
	const ashburn = pages.get('us/ashburn');
	expect(ashburn).toBeDefined();
	if (!ashburn) return;
	expect(ashburn.country).toBe('US');
	expect(ashburn.total).toBeGreaterThan(0);
	expect(ashburn.precision.building + ashburn.precision.address).toBeGreaterThan(0);
	expect(ashburn.sites.length).toBeLessThanOrEqual(50);
	expect(ashburn.sites[0]?.slug).not.toBe('');
	const capacities = ashburn.sites.map(({ capacityMw }) => capacityMw ?? -1);
	expect(capacities).toEqual(capacities.toSorted((a, b) => b - a));
});
