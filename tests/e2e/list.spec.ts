import type { Page } from '@playwright/test';
import { STATUS_LABEL } from '#lib/data/labels.ts';
import { siteTitle } from '#lib/data/sites.ts';
import { count } from '#lib/hud/count.ts';
import {
	building,
	expect,
	filterOf,
	filterResult,
	linkOf,
	live,
	lockId,
	mapLibraryFile,
	openFilter,
	recordOf,
	sites,
	test
} from './fixtures.ts';

const total = count(sites.length);
const planned = sites.filter(({ status }) => status === 'planned');
const plannedByCountry = new Map<string, number>();
for (const { country } of planned)
	plannedByCountry.set(country, (plannedByCountry.get(country) ?? 0) + 1);
const narrow = [...plannedByCountry]
	.filter(([, n]) => n > 100 && n <= 200)
	.sort((a, b) => a[1] - b[1])[0];
if (!narrow) throw new Error('No country with over 100 and at most 200 planned sites');
const [plannedCountry, plannedInCountry] = narrow;
const bodyRows = (page: Page) => page.getByRole('row').filter({ has: page.getByRole('rowheader') });
const shown = (page: Page) => page.getByRole('region', { name: 'Sites' }).locator('.shown');
const { compare } = new Intl.Collator('en', { numeric: true });

test('the list sorts, finds and filters without the map', async ({ page, tileHost }) => {
	const requested: string[] = [];
	page.on('request', (request) => requested.push(request.url()));
	await page.goto('/list');
	await expect(shown(page)).toHaveText(`100 of ${total} sites`);
	await expect(bodyRows(page)).toHaveCount(100);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Data center list');

	const header = (name: string) => page.getByRole('columnheader', { name });
	await expect(header('Name')).toHaveAttribute('aria-sort', 'ascending');
	const cities = page.locator('[data-label="City"]');
	const known = sites.flatMap(({ city }) => city ?? []);
	await header('City').getByRole('button').click();
	await expect(header('City')).toHaveAttribute('aria-sort', 'ascending');
	await expect(page.locator('[aria-sort]')).toHaveCount(1);
	await expect(cities).toHaveText(known.toSorted(compare).slice(0, 100));
	await header('City').getByRole('button').click();
	await expect(header('City')).toHaveAttribute('aria-sort', 'descending');
	// Sites without a city stay at the end.
	await expect(cities).toHaveText(known.toSorted((a, b) => compare(b, a)).slice(0, 100));

	await openFilter(page);
	await filterOf(page)
		.getByRole('checkbox', { name: new RegExp(`^${STATUS_LABEL.planned}`) })
		.check();
	await expect(shown(page)).toHaveText(`100 of ${count(planned.length)} sites`);
	expect(linkOf(page).get('status')).toBe('planned');
	await filterOf(page).getByRole('combobox', { name: 'Country' }).selectOption(plannedCountry);
	await expect(shown(page)).toHaveText(`100 of ${count(plannedInCountry)} sites`);
	expect(linkOf(page).get('country')).toBe(plannedCountry);
	await page.getByRole('button', { name: `Show ${count(plannedInCountry - 100)} more` }).click();
	await expect(bodyRows(page)).toHaveCount(plannedInCountry);
	await expect(bodyRows(page).nth(100).getByRole('button')).toBeFocused();
	await expect(page.getByRole('button', { name: /^Show \d+ more$/ })).toHaveCount(0);

	const find = page.getByRole('searchbox', { name: 'Search' });
	await find.fill('qqqqzzzz');
	await expect(page.getByText('No site matches.').first()).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(bodyRows(page)).toHaveCount(100);
	await filterOf(page).getByRole('button', { name: 'Clear' }).click();
	await find.fill(building.name as string);
	await expect(shown(page)).toContainText('best match first');
	await expect(bodyRows(page).first()).toContainText(building.name as string);
	await expect(page.locator('[aria-sort]')).toHaveCount(0);

	expect(requested.filter((url) => url.endsWith(mapLibraryFile()))).toEqual([]);
	expect(tileHost.requests).toBe(0);
});

test('a record opens and closes with the focus, and follows to the map', async ({
	page,
	isMobile
}) => {
	const first = planned.toSorted((a, b) => compare(siteTitle(a), siteTitle(b)))[0];
	if (!first) throw new Error('No planned site');
	await page.goto('/list#status=planned');
	await expect(filterResult(page)).toHaveText(`${count(planned.length)} of ${total} sites`);
	const button = bodyRows(page).first().getByRole('button');
	await expect(button).toHaveText(siteTitle(first));
	const id = await bodyRows(page).first().getAttribute('data-site');
	await button.focus();
	await page.keyboard.press('Enter');
	const record = page.getByRole('region', { name: `: ${siteTitle(first)}` });
	await expect(record.getByRole('heading', { level: 2 })).toBeFocused();
	expect(lockId(page)).toBe(id);
	await expect(record.getByRole('button', { name: /orbit/ })).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(record).toHaveCount(0);
	await expect(button).toBeFocused();
	expect(Object.fromEntries(linkOf(page))).toEqual({ status: 'planned' });

	const link = { lock: String(building.id), status: 'planned' };
	await page.goto(`/list#${new URLSearchParams(link)}`);
	await expect(recordOf(page, building)).toBeVisible();
	await page.getByRole('link', { name: 'Open on map' }).click();
	await live(page);
	await expect(page).toHaveURL(/\/#/);
	await expect(recordOf(page, building)).toBeVisible();
	await expect(filterResult(page)).toHaveText(`${count(planned.length)} of ${total} sites`);
	expect(linkOf(page).get('status')).toBe('planned');
	expect(lockId(page)).toBe(link.lock);

	// On a phone the record covers the way back to the list.
	if (isMobile) {
		await recordOf(page, building).getByRole('button', { name: 'Release' }).click();
	}
	const filter = await openFilter(page);
	await filter.getByRole('link', { name: 'Open as list' }).click();
	await expect(page).toHaveURL(/\/list#/);
	await expect(shown(page)).toHaveText(`100 of ${count(planned.length)} sites`);
	expect(Object.fromEntries(linkOf(page))).toEqual(isMobile ? { status: 'planned' } : link);
	await expect(recordOf(page, building)).toHaveCount(isMobile ? 0 : 1);
});
