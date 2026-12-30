import { count } from '#lib/hud/count.ts';
import {
	BUILDING_ZOOM,
	building,
	cameraBeside,
	expandRecord,
	expect,
	expectCameraOn,
	live,
	mapLibraryFile,
	mapOf,
	mapStatusOf,
	meta,
	openFilter,
	pressMarker,
	recordOf,
	searchButton,
	searchOf,
	test,
	withoutWebGL2
} from './fixtures.ts';

const total = count(meta.total);

test.use({
	expectedErrors: /^Failed to load resource|Failed to fetch dynamically imported module/
});

test('without WebGL2 the list opens, with the record of the link and an explanation', async ({
	page,
	tileHost
}) => {
	const requested: string[] = [];
	page.on('request', (request) => requested.push(request.url()));
	await withoutWebGL2(page);

	await page.goto('/robots.txt');
	await page.goto(`/#lock=${building.id}`);
	await expect(page).toHaveURL(new RegExp(`/list#lock=${building.id}$`));
	await expect(page.getByRole('status').first()).toContainText('No map: WebGL2 is missing.');
	await expect(recordOf(page, building)).toBeVisible();
	await expect(page.getByRole('table')).toBeVisible();
	// Every way to the map would lead right back.
	await expect(page.getByRole('link', { name: 'Open on map' })).toHaveCount(0);
	await expect(page.getByRole('banner').getByRole('link')).toHaveCount(0);
	expect(requested.filter((url) => url.endsWith(mapLibraryFile()))).toEqual([]);
	expect(tileHost.requests).toBe(0);

	await page.goBack();
	await expect(page).toHaveURL(/robots\.txt$/);
});

for (const [what, file] of [
	['words of the search', '**/data/search.json'],
	['search worker', '**/search.worker*.js']
] as const) {
	test(`${what} missing: both searches say so and recover`, async ({ page }) => {
		await page.route(file, (route) => route.fulfill({ status: 500 }));
		await page.goto('/');
		await live(page);
		await searchButton(page).click();
		const search = searchOf(page);
		await expect(search.getByText('Search did not load.').first()).toBeVisible();
		await page.unroute(file);
		await search.getByRole('button', { name: 'Try again' }).click();
		await expect(search.getByRole('option').first()).toBeVisible();

		await page.route(file, (route) => route.fulfill({ status: 500 }));
		await page.goto('/list');
		await page.getByRole('searchbox', { name: 'Search' }).fill(building.name as string);
		await expect(page.getByText('Search did not load.')).toBeVisible();
		await expect(page.getByRole('row').nth(1)).toBeVisible();
		await page.unroute(file);
		await page.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByRole('row').nth(1)).toContainText(building.name as string);
	});
}

for (const outage of ['down', 'no-tiles'] as const) {
	const what = outage === 'down' ? 'tile host' : 'tiles behind a working TileJSON';
	test(`${what} unavailable: markers still work, and the map recovers`, async ({
		page,
		isMobile,
		tileHost
	}) => {
		tileHost.state = outage;
		await page.goto(cameraBeside(building.position, 11, 90));
		await expect(mapOf(page)).toHaveAttribute('data-status', 'no-tiles');
		await expect(mapStatusOf(page)).toContainText('Detailed map unavailable.');

		await pressMarker(page, 90, isMobile);
		await expectCameraOn(page, building, BUILDING_ZOOM);
		await expect(mapOf(page)).toHaveAttribute('data-status', 'no-tiles');

		tileHost.state = 'up';
		// The map also retries on this event, which saves the wait for its timer.
		await page.evaluate(() => dispatchEvent(new Event('online')));
		await expect(mapOf(page)).toHaveAttribute('data-status', 'live');
		await expect(page.getByText('Detailed map unavailable.')).toHaveCount(0);
	});
}

test('an outage is reported on a screen that needs a single tile', async ({ page, tileHost }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	tileHost.state = 'no-tiles';
	await page.goto('/');
	await expect(mapOf(page)).toHaveAttribute('data-status', 'no-tiles');
});

test('a failed site index is reported', async ({ page }) => {
	await page.route('**/data/index.json', (route) => route.fulfill({ status: 500 }));
	await page.goto('/');
	await expect(mapOf(page)).toHaveAttribute('data-status', 'no-sites');
	const status = mapStatusOf(page);
	await expect(status).toContainText('Site list did not load.');

	await page.unroute('**/data/index.json');
	await status.getByRole('button', { name: 'Reload' }).click();
	await live(page);

	await page.route('**/data/index.json', (route) => route.fulfill({ status: 500 }));
	await page.goto('/list');
	await expect(page.getByText('Site list did not load.')).toBeVisible();
	await page.unroute('**/data/index.json');
	await page.getByRole('button', { name: 'Reload' }).click();
	await expect(page.getByRole('table')).toBeVisible();
});

// Bug: the map that was gone still took the sites, and wrote its camera to the address of the list.
test('the map can be left before its sites arrive', async ({ page }) => {
	const { promise: asked, resolve: release } = Promise.withResolvers<void>();
	await page.route('**/data/index.json', async (route) => {
		await asked;
		await route.continue();
	});
	await page.goto('/');
	await expect(page.locator('.map canvas')).toBeVisible();
	const filter = await openFilter(page);
	await filter.getByRole('link', { name: 'Open as list' }).click();
	await expect(page).toHaveURL(/\/list/);
	release();
	await expect(page.getByRole('row').nth(1)).toBeVisible();
	expect(new URL(page.url()).hash).toBe('');
});

test('a record that did not load can be asked for again', async ({ page }) => {
	await page.route('**/data/details/*.json', (route) => route.fulfill({ status: 500 }));
	await page.goto(`/#lock=${building.id}`);
	const record = recordOf(page, building);
	await expandRecord(record);
	const failure = record.getByText('Record did not load.');
	await expect(failure).toBeVisible();
	// What the map knows stays, but nothing claims a source.
	await expect(record.getByRole('definition').first()).toHaveText(building.name as string);
	await expect(record.getByRole('link', { name: /, source$/ })).toHaveCount(0);

	await page.unroute('**/data/details/*.json');
	await record.getByRole('button', { name: 'Try again' }).click();
	await expect(record.getByRole('link', { name: 'Page of this site' })).toBeVisible();
	await expect(record.getByRole('link', { name: /, source$/ })).toHaveCount(0);
	await expect(failure).toHaveCount(0);
});

test('asking again by keyboard keeps the focus in the record', async ({ page }) => {
	await page.route('**/data/details/*.json', (route) => route.fulfill({ status: 500 }));
	await page.goto(`/#lock=${building.id}`);
	const record = recordOf(page, building);
	await expandRecord(record);
	await record.getByRole('button', { name: 'Try again' }).focus();
	await page.unroute('**/data/details/*.json');
	await page.keyboard.press('Enter');
	await expect(record.getByRole('link', { name: 'Page of this site' })).toBeVisible();
	await expect(record.locator(':focus')).toHaveCount(1);
});

test('a page whose scripts never arrive says what to do', async ({ page }) => {
	await page.route('**/_app/immutable/entry/*.js', (route) => route.fulfill({ status: 404 }));
	await page.goto('/');
	const status = mapStatusOf(page);
	const advice = status.getByText('Check the connection, then reload the page.');
	await expect(status.getByText('Starting map.')).toBeVisible();
	await expect(advice).toBeHidden();
	// Skips the wait of 15 seconds.
	await page.evaluate(() => {
		for (const animation of document.getAnimations()) animation.finish();
	});
	await expect(advice).toBeVisible();
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('the numbers, the meaning of the markers and an explanation are readable', async ({
		page
	}) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(page.getByRole('banner').getByText(total, { exact: true })).toBeVisible();
		// Text locators skip everything inside <noscript>.
		const explanation = page.locator('noscript p').first();
		await expect(explanation).toHaveText('No map: JavaScript is off.');
		await expect(explanation).toBeVisible();
		await expect(page.getByText('Starting map.')).toBeHidden();
		await expect(page.getByRole('group', { name: 'Map controls' })).toBeHidden();
		const operating = page.getByText(count(meta.status.operating), { exact: true });
		await operating.scrollIntoViewIfNeeded();
		await expect(operating).toBeInViewport();
	});
});
