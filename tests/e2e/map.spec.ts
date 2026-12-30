import { count } from '#lib/hud/count.ts';
import {
	camera,
	expect,
	filterOf,
	live,
	mapLibraryFile,
	mapStatusOf,
	meta,
	test
} from './fixtures.ts';

test('loads the map and shows the numbers of the dataset', async ({ page, isMobile, tileHost }) => {
	const failed: string[] = [];
	const requested: string[] = [];
	page.on('request', (request) => requested.push(request.url()));
	page.on('requestfailed', (request) => failed.push(request.url()));
	page.on('response', (response) => {
		if (response.status() >= 400) failed.push(`${response.status()}: ${response.url()}`);
	});

	await page.goto('/');
	await live(page);
	await expect(mapStatusOf(page)).toBeEmpty();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('DCLASSIFIED');

	const totals = page.getByRole('banner').locator('dl');
	await expect(totals.locator('dt')).toHaveText(['Sites', 'Operators', 'Countries', 'Updated']);
	await expect(totals.locator('dd')).toHaveText([
		count(meta.total),
		count(meta.operators),
		count(meta.countries),
		meta.generated
	]);

	const filter = filterOf(page);
	const [precisions, statuses] = [
		filter.getByRole('group', { name: 'Shape: location precision' }),
		filter.getByRole('group', { name: 'Fill: status' })
	];
	if (isMobile) {
		await expect(precisions).toBeHidden();
		await filter.locator('summary').first().tap();
	}
	await expect(precisions).toBeVisible();
	const shown = (values: Record<string, number>) =>
		Object.values(values).filter(Boolean).map(count);
	await expect(precisions.locator('.count')).toHaveText(shown(meta.precision));
	await expect(statuses.locator('.count')).toHaveText(shown(meta.status));

	expect(failed).toEqual([]);
	// The TileJSON and at least one tile came from the stub.
	expect(tileHost.requests).toBeGreaterThan(1);
	// Proves that the file name the test without WebGL2 looks for is the right one.
	expect(requested.filter((url) => url.endsWith(mapLibraryFile()))).toHaveLength(1);
});

test('restores the camera of a shared link', async ({ page }) => {
	const hash = '#map=11.5/-6.25/106.95/0/62';
	await page.goto(`/${hash}`);
	await live(page);
	expect(new URL(page.url()).hash).toBe(hash);

	await page.getByRole('button', { name: 'Zoom in' }).click();
	await expect
		.poll(() => camera(page))
		.toEqual({ zoom: 12.5, lat: -6.25, lon: 106.95, bearing: 0, pitch: 62 });
});
