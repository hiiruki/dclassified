import type { Page } from '@playwright/test';
import { countryName } from '#lib/data/labels.ts';
import { count } from '#lib/hud/count.ts';
import {
	camera,
	expect,
	filterOf,
	filterResult,
	linkOf,
	live,
	lockId,
	openFilter,
	recordOf,
	searchButton,
	searchOf,
	sites,
	test
} from './fixtures.ts';

/** Values from the one most sites have to the rarest. */
function byFrequency(values: (string | null)[]): string[] {
	const counts = new Map<string, number>();
	for (const value of values) if (value) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1]).map(([value]) => value);
}
const operator = byFrequency(sites.map((site) => site.operator)).find((name) =>
	/^[A-Z][a-z]{6,}$/.test(name)
) as string;
const CODE = /\b[A-Z]{3}\d{2}\b/;
/** A mapped building whose name has a code that no other name has. */
const coded = sites.find(({ name, precision }) => {
	const code = name?.match(CODE)?.[0];
	return (
		code !== undefined &&
		precision === 'building' &&
		sites.filter((other) => other.name?.includes(code)).length === 1
	);
});
if (!coded?.name) throw new Error('No site with a code of its own');
const code = coded.name.match(CODE)?.[0] as string;

const field = (page: Page) => searchOf(page).getByRole('combobox', { name: 'Search' });
/** @param detail how the line under the title begins */
const row = (page: Page, title: string, detail: string) =>
	searchOf(page)
		.getByRole('option')
		.filter({ has: page.getByText(title, { exact: true }) })
		.filter({
			has: page.locator('.detail', { hasText: new RegExp(`^${RegExp.escape(detail)}\\. `) })
		});

/** The button says so as soon as the search was asked for, before the dialog shows. */
async function expectNoSearch(page: Page) {
	await expect(searchOf(page)).toBeHidden();
	expect(await searchButton(page).textContent()).not.toContain('loading');
}

test('a site is searched, locked and kept by keyboard', async ({ page, isMobile }) => {
	test.skip(isMobile, 'Keyboards belong to the desktop project');
	await page.goto('/');
	await live(page);
	await page.keyboard.press('/');
	await expect(field(page)).toBeFocused();
	await expect(field(page)).toHaveValue('');

	const typo = operator.slice(0, 3) + operator.slice(4);
	await page.keyboard.type(typo);
	const own = sites.filter((site) => site.operator === operator);
	await expect(row(page, operator, 'Operator')).toContainText(`${count(own.length)} sites`);
	await expect(row(page, operator, 'Operator')).toHaveAttribute('aria-selected', 'true');

	// Enter right after the last letter waits for the answer to it.
	await page.keyboard.press('ControlOrMeta+a');
	await page.keyboard.type(code.toLowerCase());
	await page.keyboard.press('Enter');
	const record = recordOf(page, coded);
	await expect(record.getByRole('heading', { level: 2 })).toBeFocused();
	await expect(searchOf(page)).toBeHidden();
	expect(lockId(page)).toBe(String(coded.id));

	await page.keyboard.press('Control+k');
	await expect(field(page)).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(searchOf(page)).toBeHidden();
	await expect(record).toBeVisible();
	expect(lockId(page)).toBe(String(coded.id));

	await filterOf(page).getByRole('combobox', { name: 'Operator' }).focus();
	await page.keyboard.press('/');
	await expectNoSearch(page);
	await page.keyboard.press('Meta+k');
	await expect(field(page)).toBeFocused();

	const single = searchOf(page).getByRole('checkbox', { name: 'Open with /' });
	await single.uncheck();
	await page.reload();
	await live(page);
	await page.keyboard.press('/');
	await expectNoSearch(page);
	await page.keyboard.press('Control+k');
	await expect(field(page)).toBeFocused();
	await expect(single).not.toBeChecked();
});

test('operators and countries filter, a city only moves the camera', async ({ page }) => {
	await page.goto('/');
	await live(page);
	const total = count(sites.length);
	const [country] = byFrequency(sites.map((site) => site.country)).slice(5);
	const [cityKey = ''] = byFrequency(
		sites.map((site) => site.city && `${site.city}|${site.country}`)
	);
	const [city = '', cityCountry = ''] = cityKey.split('|');

	/** Picks a result, and gives the number of sites its row promised. */
	async function pick(title: string, detail: string) {
		const before = linkOf(page).get('map');
		await searchButton(page).click();
		await field(page).fill(title);
		const result = row(page, title, detail);
		const promised = (await result.locator('.side').textContent()) as string;
		await result.click();
		await expect(searchOf(page)).toBeHidden();
		await expect.poll(() => linkOf(page).get('map')).not.toBe(before);
		return promised;
	}

	const byOperator = sites.filter((site) => site.operator === operator).length;
	expect(await pick(operator, 'Operator')).toBe(`${count(byOperator)} sites`);
	await expect(filterResult(page)).toHaveText(`${count(byOperator)} of ${total} sites`);
	expect(linkOf(page).get('operator')).toBe(operator);

	const byCountry = sites.filter((site) => site.country === country).length;
	expect(await pick(countryName(country as string), 'Country')).toBe(`${count(byCountry)} sites`);
	await expect(filterResult(page)).toHaveText(`${count(byCountry)} of ${total} sites`);
	expect(linkOf(page).get('country')).toBe(country);
	expect(linkOf(page).get('operator')).toBeNull();

	const inCity = sites.filter((site) => site.city === city && site.country === cityCountry);
	expect(await pick(city, `City, ${countryName(cityCountry)}`)).toBe(
		`${count(inCity.length)} sites`
	);
	await expect(filterResult(page)).toHaveText(`${total} sites`);
	expect([...linkOf(page).keys()]).toEqual(['map']);
	const [lon, lat] = inCity[0]?.position ?? [0, 0];
	const at = camera(page);
	expect(Math.abs((at?.lon ?? 0) - lon)).toBeLessThan(1);
	expect(Math.abs((at?.lat ?? 0) - lat)).toBeLessThan(1);
	await openFilter(page);
	await expect(filterOf(page).getByRole('checkbox', { checked: true })).toHaveCount(0);
});

test('a search without a match says so', async ({ page }) => {
	await page.goto('/');
	await searchButton(page).click();
	await field(page).fill('qqqqzzzz');
	await expect(searchOf(page).getByText('No match for “qqqqzzzz”.')).toBeVisible();
	await searchOf(page).getByRole('button', { name: 'Close search' }).click();
	await expect(searchOf(page)).toBeHidden();
	await expect(searchButton(page)).toBeFocused();
});

test('coordinates go there and open the nearest sites', async ({ page }) => {
	await page.goto('/');
	await live(page);
	await searchButton(page).click();
	await field(page).fill('52.52, 13.405');
	const result = searchOf(page)
		.getByRole('option')
		.filter({
			has: page.getByText('52.52, 13.405', { exact: true })
		});
	await expect(result).toContainText('Coordinates. Goes there and shows nearby sites.');
	await result.click();
	await expect(searchOf(page)).toBeHidden();
	const panel = page.locator('.record');
	await expect(panel).toBeVisible();
	await expect(panel.getByRole('heading', { level: 2 })).toHaveText('Sites near 52.52, 13.405');
	await expect(panel.getByRole('button').first()).toBeVisible();
	await expect.poll(() => camera(page)?.lat).toBeCloseTo(52.52, 1);
	await expect.poll(() => camera(page)?.lon).toBeCloseTo(13.405, 1);
});
