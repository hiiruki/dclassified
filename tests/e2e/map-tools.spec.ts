import { distanceMeters } from '#lib/facility/nearby.ts';
import { count } from '#lib/hud/count.ts';
import { expect, filterResult, linkOf, live, mapOf, sites, test } from './fixtures.ts';

test('map display toggles the coverage grid and cluster weight', async ({ page }) => {
	await page.goto('/');
	await live(page);
	const display = page.locator('.display');
	await display.locator('summary').click();
	const coverage = display.getByRole('combobox', { name: 'Show' });
	await coverage.selectOption('capacity');
	await expect(mapOf(page)).toHaveAttribute('data-coverage', 'capacity');
	await expect(display.getByText('No data', { exact: true })).toBeVisible();
	await expect(display.getByText(/Share of shown sites/)).toBeVisible();
	await coverage.selectOption('');
	await expect(mapOf(page)).toHaveAttribute('data-coverage', '');
	const weight = display.getByRole('checkbox', { name: 'Known capacity (MW)' });
	await weight.check();
	await expect(weight).toBeChecked();
	await weight.uncheck();
	await expect(weight).not.toBeChecked();
});

test('map display shows published capacity circles with their coverage', async ({ page }) => {
	await page.goto('/');
	await live(page);
	const display = page.locator('.display');
	await display.locator('summary').click();
	const capacity = display.getByRole('checkbox', { name: 'Show capacity circles' });
	await expect(mapOf(page)).toHaveAttribute('data-capacity', 'false');
	await capacity.check();
	await expect(mapOf(page)).toHaveAttribute('data-capacity', 'true');
	const known = sites.filter(({ capacityMw }) => capacityMw != null).length;
	await expect(
		display.getByText(`${count(known)} of ${count(sites.length)} shown sites publish a value`)
	).toBeVisible();
	await capacity.uncheck();
	await expect(mapOf(page)).toHaveAttribute('data-capacity', 'false');
});

test('a radius in the address filters the map and list and draws a ring', async ({ page }) => {
	const anchor = sites.find(({ precision }) => precision === 'building') ?? sites[0];
	if (!anchor) throw new Error('No site');
	const [lon, lat] = anchor.position;
	const near = `${lat.toFixed(3)},${lon.toFixed(3)},25`;
	const expected = sites.filter(
		(site) =>
			distanceMeters(site.position, [Number(lon.toFixed(3)), Number(lat.toFixed(3))]) <= 25_000
	).length;
	await page.goto(`/#near=${near}`);
	await live(page);
	await expect(mapOf(page)).toHaveAttribute('data-radius', 'true');
	await expect(filterResult(page)).toHaveText(`${count(expected)} of ${count(sites.length)} sites`);
	await page.goto(`/list#near=${near}`);
	await expect(filterResult(page)).toHaveText(`${count(expected)} of ${count(sites.length)} sites`);
});

test('map display heatmap follows the shown sites', async ({ page }) => {
	await page.goto('/');
	await live(page);
	const display = page.locator('.display');
	await display.locator('summary').click();
	const heatmap = display.getByRole('checkbox', { name: 'Show site density' });
	await heatmap.check();
	await expect(heatmap).toBeChecked();
	await expect(mapOf(page)).toHaveAttribute('data-heatmap', 'true');
	await expect(display.getByText(/Density of the shown sites/)).toBeVisible();
	await heatmap.uncheck();
	await expect(heatmap).not.toBeChecked();
	await expect(mapOf(page)).toHaveAttribute('data-heatmap', 'false');
});

test('measure draws a straight line with bearing and restores it from the address', async ({
	page,
	isMobile
}) => {
	await page.goto('/#map=12/52.5/13.4/0/0');
	await live(page);
	const button = page.getByRole('button', { name: 'Measure distance' });
	await button.click();
	await expect(button).toHaveAttribute('aria-pressed', 'true');
	await expect(mapOf(page)).toHaveAttribute('data-measuring', 'true');
	const box = await mapOf(page).boundingBox();
	if (!box) throw new Error('The map has no box');
	const tap = async (x: number, y: number) =>
		isMobile ? page.touchscreen.tap(box.x + x, box.y + y) : page.mouse.click(box.x + x, box.y + y);
	await tap(box.width * 0.52, box.height * 0.45);
	await expect(button).toHaveAttribute('aria-pressed', 'true');
	await tap(box.width * 0.68, box.height * 0.52);
	await expect(button).toHaveAttribute('aria-pressed', 'false');
	await expect(mapOf(page)).toHaveAttribute('data-measuring', 'false');
	const label = await mapOf(page).getAttribute('data-measure');
	expect(label).toMatch(/^straight line · .+ · bearing \d+°$/);
	const token = linkOf(page).get('measure');
	expect(token).toBeTruthy();

	await page.reload();
	await live(page);
	await expect(mapOf(page)).toHaveAttribute('data-measure', /^straight line · .+ · bearing \d+°$/);
	await expect(page.getByRole('button', { name: 'Measure distance' })).toHaveAttribute(
		'aria-pressed',
		'false'
	);
});

test('visible sites open in the list with their bounds and can be cleared', async ({ page }) => {
	await page.goto('/#map=4/40/-77/0/0');
	await live(page);
	await page.getByRole('button', { name: 'Open visible sites in list' }).click();
	await expect(page).toHaveURL(/\/list#.*bbox=/);
	const params = linkOf(page);
	expect(params.get('bbox')).toMatch(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?,-?\d+(\.\d+)?$/);
	await expect(page.getByText(/View bounds:/)).toBeVisible();
	await expect(page.getByRole('button', { name: 'Download CSV' })).toBeVisible();
	await page.getByRole('button', { name: 'Clear bounds' }).click();
	await expect(page.getByText(/View bounds:/)).toHaveCount(0);
	await expect.poll(() => linkOf(page).get('bbox')).toBeNull();
});

test('a cluster site set becomes the list and can be cleared', async ({ page }) => {
	const [a, b] = sites.slice(0, 2);
	if (!a || !b) throw new Error('Need two sites');
	await page.goto(`/list#sites=${a.id},${b.id}`);
	await expect(page.getByRole('table')).toBeVisible();
	await expect(page.getByRole('row')).toHaveCount(3);
	await expect(page.getByText(`Cluster selection: 2 of 2 sites.`)).toBeVisible();
	await page.getByRole('button', { name: 'Show all' }).click();
	await expect.poll(() => linkOf(page).get('sites')).toBeNull();
	await expect.poll(async () => page.getByRole('row').count()).toBeGreaterThan(3);
});
