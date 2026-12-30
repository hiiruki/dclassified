import { STATUS_LABEL } from '#lib/data/labels.ts';
import { siteTitle } from '#lib/data/sites.ts';
import { expect, facilityOf, sites, test } from './fixtures.ts';

test('compare resolves slug links, shows facts and updates the address', async ({ page }) => {
	const [a, b] = sites.filter((site) => site.name && site.operator);
	if (!a || !b) throw new Error('Need two named sites');
	const aSlug = facilityOf(a).slug;
	const bSlug = facilityOf(b).slug;
	await page.goto(`/compare?sites=${aSlug},${bSlug}`);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Compare data centers');
	await expect(page.getByRole('columnheader', { name: siteTitle(a) })).toBeVisible();
	await expect(page.getByRole('columnheader', { name: siteTitle(b) })).toBeVisible();
	await expect(
		page.getByRole('row').filter({ hasText: 'Operator' }).getByRole('cell').first()
	).toHaveText(a.operator ?? 'No public record');
	await expect(page.getByText(STATUS_LABEL[a.status]).first()).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Straight-line distances' })).toBeVisible();

	await page.getByRole('button', { name: `Remove ${siteTitle(a)}` }).click();
	await expect(page.getByRole('columnheader', { name: siteTitle(a) })).toHaveCount(0);
	await expect(page.getByText('Add one more site to compare.')).toBeVisible();
	expect(new URL(page.url()).searchParams.get('sites')).toBe(bSlug);
});

test('a site page links to compare and the picker adds another site', async ({ page }) => {
	const [a, candidate] = sites.filter((site) => site.name && site.operator);
	if (!a || !candidate) throw new Error('Need two named sites');
	await page.goto(`/dc/${facilityOf(a).slug}`);
	const compare = page.getByRole('link', { name: 'Compare' });
	const href = new URL((await compare.getAttribute('href')) ?? '', page.url());
	expect(href.pathname).toBe('/compare');
	expect(href.searchParams.get('sites')).toBe(facilityOf(a).slug);
	await compare.click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Compare data centers');
	await expect(page.getByRole('columnheader', { name: siteTitle(a) })).toBeVisible();
	const search = page.getByRole('searchbox', { name: 'Add a site' });
	await search.fill(siteTitle(candidate));
	const match = page.locator('.matches button').first();
	await expect(match).toBeVisible();
	await match.click();
	await expect(page.locator('.chip')).toHaveCount(2);
	expect(new URL(page.url()).searchParams.get('sites')).toContain(String(candidate.id));
});
