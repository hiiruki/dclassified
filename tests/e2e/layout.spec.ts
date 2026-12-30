import type { Locator, Page } from '@playwright/test';
import { siteTitle } from '#lib/data/sites.ts';
import {
	building,
	camera,
	canvasOf,
	expandRecord,
	expect,
	filterOf,
	live,
	mapOf,
	openFilter,
	pathOf,
	recordOf,
	searchButton,
	searchOf,
	sites,
	test
} from './fixtures.ts';

test('everything works by keyboard', async ({ page, isMobile }) => {
	test.skip(isMobile, 'Keyboards belong to the desktop project');
	await page.goto('/#map=6/48/11/0/0');
	await expect(mapOf(page)).toHaveAttribute('data-status', 'live');

	const canvas = canvasOf(page);
	const filter = filterOf(page);
	const button = (name: string) => page.getByRole('button', { name });
	const link = (name: string) => page.getByRole('link', { name });
	const stops = [
		searchButton(page),
		canvas,
		filter.locator('summary').first(),
		link('Open as list'),
		...(await filter.getByRole('group', { name: 'Quick filters' }).getByRole('button').all()),
		...(await filter
			.getByRole('group', { name: 'Shape: location precision' })
			.getByRole('checkbox')
			.all()),
		...(await filter.getByRole('group', { name: 'Fill: status' }).getByRole('checkbox').all()),
		filter.getByRole('combobox', { name: 'Operator' }),
		filter.getByRole('combobox', { name: 'Country' }),
		filter.locator('details.extra > summary'),
		filter.locator('details.legend > summary'),
		button('Play year playback'),
		page.getByRole('slider', { name: 'Built by' }),
		button('Log'),
		page.locator('.display > summary'),
		button('Zoom in'),
		button('Zoom out'),
		button('World view'),
		button('Open visible sites in list'),
		button('My location'),
		button('Measure distance'),
		button('Performance mode'),
		link('© OpenStreetMap contributors'),
		link('© OpenMapTiles'),
		link('OpenFreeMap'),
		link('About'),
		link('changelog')
	];
	expect(stops).toHaveLength(36);
	for (const stop of stops) {
		await page.keyboard.press('Tab');
		await expect(stop).toBeFocused();
		await expect(stop).toHaveCSS('outline-style', 'solid');
		await expect(stop).toHaveCSS('outline-width', '2px');
	}

	await canvas.focus();
	const zoom = () => camera(page)?.zoom;
	await page.keyboard.press('ArrowRight');
	await expect.poll(() => camera(page)?.lon).toBeGreaterThan(11);
	await page.keyboard.press('ArrowUp');
	await expect.poll(() => camera(page)?.lat).toBeGreaterThan(48);
	await page.keyboard.press('+');
	await expect.poll(zoom).toBe(7);
	await page.keyboard.press('-');
	await expect.poll(zoom).toBe(6);

	await filter.locator('summary').first().focus();
	const content = filter.getByRole('group', { name: 'Fill: status' });
	await expect(content).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(content).toBeHidden();
	await page.keyboard.press('Space');
	await expect(content).toBeVisible();

	await button('Zoom in').focus();
	await page.keyboard.press('Enter');
	await expect.poll(zoom).toBe(7);
	await button('Zoom out').focus();
	await page.keyboard.press('Enter');
	await expect.poll(zoom).toBe(6);
	await button('World view').focus();
	await page.keyboard.press('Enter');
	await expect.poll(zoom).toBeLessThan(4);
});

const longest = sites.reduce((a, b) => (siteTitle(b).length > siteTitle(a).length ? b : a));

async function expectNoOverflow(page: Page, width: number) {
	const overflow = await page.evaluate(() => {
		const { scrollWidth } = document.documentElement;
		return { scrollWidth, innerWidth };
	});
	expect(overflow).toEqual({ scrollWidth: width, innerWidth: width });
}

const expectInside = (panel: Locator) => expect(panel).toBeInViewport({ ratio: 1 });

/** Nothing sticks out sideways, and the attribution can be read and followed. */
async function expectToFit(page: Page, width: number) {
	await expectNoOverflow(page, width);
	// A phone has no room for the version.
	await expectUsable(page.getByRole('contentinfo').getByRole('link'), width < 640 ? 4 : 5);
}

async function expectUsable(targets: Locator, count: number) {
	await expect(targets).toHaveCount(count);
	for (const target of await targets.all()) {
		await expect(target).toBeInViewport({ ratio: 1 });
		// Fails when something covers it.
		await target.click({ trial: true });
	}
}

for (const [width, height] of [
	[1440, 900],
	[390, 844],
	[320, 640],
	[844, 390]
] as const) {
	test(`the map fits ${width}x${height}, with each panel open`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await page.goto('/');
		await live(page);
		await expectToFit(page, width);

		const summary = filterOf(page).locator('summary').first();
		const startsOpen = await filterOf(page).locator('fieldset').first().isVisible();
		await summary.click();
		await expectToFit(page, width);
		if (!startsOpen) {
			await expectInside(filterOf(page));
			await summary.click();
		}

		const readout = page.getByRole('region', { name: 'Readout' });
		await readout.getByRole('button').click();
		await expectInside(readout.getByRole('region', { name: 'Log' }));
		await expectToFit(page, width);
		await readout.getByRole('button').click();

		await searchButton(page).click();
		await expect(searchOf(page).getByRole('option').first()).toBeVisible();
		await expectInside(searchOf(page));
		await searchOf(page).getByRole('button', { name: 'Close search' }).click({ trial: true });
		await expectNoOverflow(page, width);
	});

	test(`the pages to read fit ${width}x${height}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		for (const path of [pathOf(longest), pathOf(building), '/about', '/stats']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
			await expectNoOverflow(page, width);
		}
		await page.goto(pathOf(building));
		const outline = page.getByRole('img', { name: 'Outline of the building' });
		await outline.scrollIntoViewIfNeeded();
		const box = await outline.boundingBox();
		expect(box?.x).toBeGreaterThanOrEqual(0);
		expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(width);
	});

	test(`the list fits ${width}x${height}`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await page.goto(`/list#lock=${longest.id}`);
		await expect(recordOf(page, longest)).toBeVisible();
		await openFilter(page);
		await expectNoOverflow(page, width);
		const toolbar = await page.evaluate(() => {
			const bar = document.querySelector<HTMLElement>('.bar');
			const head = document.querySelector<HTMLElement>('thead');
			const map = document.querySelector<HTMLElement>('.to-map');
			if (!bar || !head) return null;
			return {
				overflows: bar.scrollHeight > bar.clientHeight,
				overlaps: map
					? map.getBoundingClientRect().bottom > head.getBoundingClientRect().top
					: false
			};
		});
		expect(toolbar).toEqual({ overflows: false, overlaps: false });
		await page.getByRole('searchbox', { name: 'Search' }).fill(siteTitle(longest));
		await expect(page.getByRole('row').nth(1)).toContainText(siteTitle(longest));
		await expectNoOverflow(page, width);
	});

	test(`fits ${width}x${height} with the longest name on record`, async ({ page }) => {
		await page.setViewportSize({ width, height });
		await page.goto(`/#lock=${longest.id}`);
		const record = recordOf(page, longest);
		await expect(record).toBeVisible();
		await expectToFit(page, width);
		await expandRecord(record);
		await expect(record.getByRole('link', { name: 'Name, source' })).toBeVisible();
		await expectToFit(page, width);
		expect(await record.evaluate((panel) => panel.scrollWidth - panel.clientWidth)).toBe(0);
		await expectUsable(page.getByRole('group', { name: 'Map controls' }).getByRole('button'), 7);
	});
}

test('a location notice leaves the controls and footer usable on short screens', async ({
	page
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'geolocation', {
			configurable: true,
			value: {
				getCurrentPosition(_success: PositionCallback, error?: PositionErrorCallback | null) {
					error?.({ code: 1 } as GeolocationPositionError);
				}
			}
		});
	});
	for (const [width, height] of [
		[320, 640],
		[844, 390]
	] as const) {
		await page.setViewportSize({ width, height });
		await page.goto('/');
		await live(page);
		await page.getByRole('button', { name: 'My location' }).click();
		await expect(page.getByText('Location permission denied.', { exact: true })).toBeVisible();
		await expectToFit(page, width);
		await expectUsable(page.getByRole('group', { name: 'Map controls' }).getByRole('button'), 7);
	}
});

test('on a phone the record is a sheet that peeks and opens', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Wide screens show the record beside the map');
	await page.goto(`/#lock=${building.id}`);
	const record = recordOf(page, building);
	await expect(record).toBeVisible();
	const height = page.viewportSize()?.height as number;
	const share = async () => ((await record.boundingBox())?.height ?? 0) / height;
	const controls = page.getByRole('group', { name: 'Map controls' }).getByRole('button');

	await expect(record.getByRole('definition').first()).toBeHidden();
	expect(await share()).toBeLessThan(0.25);
	await expectUsable(controls, 7);

	const toggle = record.getByRole('button', { name: 'Record', exact: true });
	await toggle.tap();
	await expect(record.getByRole('link', { name: 'Name, source' })).toBeVisible();
	expect(await share()).toBeGreaterThan(0.4);
	expect(await share()).toBeLessThanOrEqual(0.601);
	await expectUsable(controls, 7);

	await toggle.tap();
	await expect(record.getByRole('definition').first()).toBeHidden();
	expect(await share()).toBeLessThan(0.25);
	await record.getByRole('button', { name: 'Release' }).tap();
	await expect(record).toHaveCount(0);
});
