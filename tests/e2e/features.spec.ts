import { readdirSync, readFileSync } from 'node:fs';
import { operatorSlug } from '#lib/data/operator.ts';
import type { Facility } from '#lib/data/schema.ts';
import { count } from '#lib/hud/count.ts';
import { expect, filterResult, linkOf, openFilter, sites, test } from './fixtures.ts';

const records: Facility[] = readdirSync('static/data/details').flatMap((file) =>
	JSON.parse(readFileSync(`static/data/details/${file}`, 'utf8'))
);
const active = records.filter(({ removed }) => removed === null);

test('timeline groups years and links to the filtered list', async ({ page }) => {
	await page.goto('/timeline');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Data centers by year built');
	const year = active
		.flatMap((facility) => facility.yearBuilt?.[0]?.value ?? [])
		.toSorted((a, b) => b - a)[0];
	if (year === undefined) throw new Error('No year built in the dataset');
	await page
		.getByRole('link', { name: new RegExp(`^${year}\\b`) })
		.first()
		.click();
	await expect(page).toHaveURL(/\/list#.*built=/);
	expect(linkOf(page).get('built')).toBe(String(year));
	const expected = sites.filter(({ yearBuilt }) => yearBuilt != null && yearBuilt <= year).length;
	await expect(filterResult(page)).toHaveText(`${count(expected)} of ${count(sites.length)} sites`);
});

test('operator pages list their sites and known capacity', async ({ page }) => {
	const counts = new Map<string, number>();
	for (const { operator } of sites)
		if (operator) counts.set(operator, (counts.get(operator) ?? 0) + 1);
	const operator = [...counts].find(([name, n]) => n >= 2 && /^[A-Za-z]/.test(name))?.[0];
	if (!operator) throw new Error('No operator with two sites');
	await page.goto(`/operator/${operatorSlug(operator)}`);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(operator);
	await expect(page.getByRole('heading', { name: 'Sites' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open as list' })).toHaveAttribute(
		'href',
		/operator=/
	);
});

test('quality and changes pages expose coverage and history', async ({ page }) => {
	await page.goto('/quality');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Data quality');
	await expect(page.getByRole('columnheader', { name: 'Field' })).toBeVisible();
	await expect(page.getByText('Field coverage')).toBeVisible();
	await page.goto('/changes');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dataset changes');
	await expect(page.getByText('Initial dataset')).toBeVisible();
});

test('site pages show security details, sources and operator link', async ({ page }) => {
	const secured = active.find((facility) => facility.security?.[0]?.value.length);
	if (!secured) throw new Error('No site has security details');
	await page.goto(`/dc/${secured.slug}`);
	await expect(page.getByRole('heading', { name: 'Security details' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Sources' })).toBeVisible();
	if (secured.operator[0]) {
		const countOfOperator = sites.filter(
			({ operator }) => operator === secured.operator[0]?.value
		).length;
		if (countOfOperator >= 2) {
			await expect(page.getByRole('link', { name: /Operator page for/ })).toHaveAttribute(
				'href',
				new RegExp(`operator/${operatorSlug(secured.operator[0].value)}$`)
			);
		}
	}
});

test('campus pages group exact addresses and link from site pages', async ({ page }) => {
	const { campusPages } = await import('#lib/facility/campus.ts');
	const campus = [...(await campusPages()).values()].find(
		({ active, address }) => active >= 2 && address !== null
	);
	if (!campus) throw new Error('No campus with two active sites');
	const member = campus.sites.find(({ removed }) => removed === null);
	if (!member) throw new Error('No active campus member');
	await page.goto(`/campus/${campus.slug}`);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Sites at ${campus.address}`);
	await expect(page.getByText('Published capacity')).toBeVisible();
	await page.goto(`/dc/${member.slug}`);
	await expect(
		page.getByRole('link', { name: /sites at this address or building/ })
	).toHaveAttribute('href', new RegExp(`/campus/${campus.slug}$`));
});

test('sources page counts claims by field and source', async ({ page }) => {
	await page.goto('/sources');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sources and provenance');
	await expect(page.getByRole('heading', { name: 'Claims by source' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Claims by field' })).toBeVisible();
	await expect(page.getByRole('heading', { name: 'Most cited domains' })).toBeVisible();
	await expect(page.getByRole('link', { name: /OpenStreetMap/ }).first()).toBeVisible();
});

test('list exports the current view and filters by capacity', async ({ page }) => {
	await page.goto('/list');
	await expect(page.getByRole('button', { name: 'Download CSV' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download GeoJSON' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Copy view link' })).toBeVisible();
	const filter = await openFilter(page);
	const expected = sites.filter(({ capacityMw }) => capacityMw != null && capacityMw >= 100).length;
	await filter.getByRole('combobox', { name: 'Capacity' }).selectOption('100');
	await expect(filterResult(page)).toHaveText(`${count(expected)} of ${count(sites.length)} sites`);
	expect(linkOf(page).get('capacity')).toBe('100');
	const download = page.waitForEvent('download');
	await page.getByRole('button', { name: 'Download CSV' }).click();
	const file = await download;
	expect(file.suggestedFilename()).toBe('dclassified-sites.csv');
});
