import type { Page } from '@playwright/test';
import { countryName, PRECISION_LABEL, STATUS_LABEL } from '#lib/data/labels.ts';
import { PRECISIONS } from '#lib/data/schema.ts';
import { type Site, siteTitle } from '#lib/data/sites.ts';
import { count } from '#lib/hud/count.ts';
import {
	building,
	camera,
	cameraBeside,
	expect,
	expectMarkerAt,
	filterOf,
	filterResult,
	linkOf,
	live,
	lockId,
	mapOf,
	mapStatusOf,
	openFilter,
	pressMarker,
	recordOf,
	sites,
	test
} from './fixtures.ts';

const total = count(sites.length);
const countries = [...new Set(sites.map(({ country }) => country))];
const inCountry = (code: string) => sites.filter(({ country }) => country === code);
const checkbox = (page: Page, label: string) =>
	filterOf(page).getByRole('checkbox', { name: new RegExp(`^${label}`) });

test('parts of the filter narrow each other, down to nothing', async ({ page }) => {
	const unfinished = sites.filter(({ status }) => status !== 'operating');
	const having = (code: string, precision: Site['precision']) =>
		unfinished.filter((site) => site.country === code && site.precision === precision).length;
	const country = countries.find((code) => having(code, 'address') > 1 && !having(code, 'country'));
	if (!country) throw new Error('No country to filter by');
	const left = unfinished.filter((site) => site.country === country);

	await page.goto('/');
	await live(page);
	const filter = await openFilter(page);
	await checkbox(page, STATUS_LABEL.planned).check();
	const planned = sites.filter(({ status }) => status === 'planned').length;
	await expect(filterResult(page)).toHaveText(`${count(planned)} of ${total} sites`);
	await checkbox(page, STATUS_LABEL.construction).check();
	await expect(filterResult(page)).toHaveText(`${count(unfinished.length)} of ${total} sites`);
	await filter.getByRole('combobox', { name: 'Country' }).selectOption(country);
	await expect(filterResult(page)).toHaveText(`${count(left.length)} of ${total} sites`);
	// Every row tells how many sites it leads to, given the other parts.
	await expect(
		filter.getByRole('group', { name: 'Shape: location precision' }).locator('.count')
	).toHaveText(PRECISIONS.map((precision) => count(having(country, precision))));

	await checkbox(page, PRECISION_LABEL.country).check();
	await expect(filterResult(page)).toHaveText(`0 of ${total} sites`);
	await expect(filter.getByText('No site matches all of this.')).toBeVisible();
	expect(linkOf(page).get('status')).toBe('construction,planned');
	expect(linkOf(page).get('country')).toBe(country);
	expect(linkOf(page).get('precision')).toBe('country');

	await filter.getByRole('button', { name: 'Clear' }).click();
	await expect(filterResult(page)).toHaveText(`${total} sites`);
	await expect(filter.locator('summary').first()).toBeFocused();
	for (const part of ['status', 'country', 'precision']) {
		expect(linkOf(page).get(part)).toBeNull();
	}
});

test('markers follow the filter, camera and locked site do not', async ({ page, isMobile }) => {
	const other = building.status === 'planned' ? 'operating' : 'planned';
	await page.goto(cameraBeside(building.position, 11, 90));
	await live(page);
	const box = await mapOf(page).boundingBox();
	const [x, y] = [(box?.width ?? 0) / 2 + 90, (box?.height ?? 0) / 2];
	await expectMarkerAt(page, x, y);
	const view = linkOf(page).get('map');

	const toggle = async () => {
		const filter = await openFilter(page);
		await checkbox(page, STATUS_LABEL[other]).click();
		// Open, it covers the map of a phone.
		if (isMobile) await filter.locator('summary').first().click();
	};
	await toggle();
	await expectMarkerAt(page, x, y, false);
	if (isMobile) await page.touchscreen.tap(x, y);
	else await page.mouse.click(x, y);
	await expect(page.locator('.record')).toHaveCount(0);
	expect(lockId(page)).toBeNull();
	expect(linkOf(page).get('map')).toBe(view);

	await toggle();
	await expectMarkerAt(page, x, y);
	// The map takes a second tap this soon for a double one, which zooms.
	if (isMobile) await page.goto(`/#lock=${building.id}`);
	else await pressMarker(page, 90, isMobile);
	const record = recordOf(page, building);
	await expect(record).toBeVisible();
	// The record takes the place of the filter on a phone. A link can still bring one.
	const reticle = mapOf(page).locator('.map-reticle');
	await expect(reticle).toHaveClass(/closed/);
	const zoom = camera(page)?.zoom;
	if (isMobile) {
		await page.evaluate((status) => {
			location.hash += `&status=${status}`;
		}, other);
	} else await toggle();
	const shown = sites.filter(({ status }) => status === other).length;
	await expect(filterResult(page)).toHaveText(`${count(shown)} of ${total} sites`);
	await expect(record).toBeVisible();
	await expect(reticle).not.toHaveClass(/hidden/);
	expect(lockId(page)).toBe(String(building.id));
	expect(camera(page)?.zoom).toBe(zoom);
});

test('a link restores camera, site and filter', async ({ page, isMobile }) => {
	const operator = sites.find(
		(site) => site.operator?.includes('&') && site.status === 'operating'
	)?.operator;
	if (!operator) throw new Error('No operator with an ampersand');
	const matching = sites.filter(
		(site) => site.operator === operator && site.status === 'operating'
	).length;
	const [lon, lat] = building.position;
	const link = {
		map: `16/${lat}/${lon}/30/55`,
		lock: String(building.id),
		operator,
		status: 'operating'
	};
	await page.goto(`/#${new URLSearchParams(link)}`);
	await live(page);
	await expect(recordOf(page, building)).toBeVisible();
	await expect(filterResult(page)).toHaveText(`${count(matching)} of ${total} sites`);
	expect(Object.fromEntries(linkOf(page))).toEqual(link);

	if (isMobile) await page.keyboard.press('Escape');
	const filter = await openFilter(page);
	await expect(filter.getByRole('combobox', { name: 'Operator' })).toHaveValue(operator);
	await expect(checkbox(page, STATUS_LABEL.operating)).toBeChecked();
});

/** Degrees of the globe between a site and the center of the first view. */
function fromStart({ position: [lon, lat] }: Site) {
	const rad = Math.PI / 180;
	const [lon0, lat0] = [-30, 30];
	return (
		Math.acos(
			Math.sin(lat * rad) * Math.sin(lat0 * rad) +
				Math.cos(lat * rad) * Math.cos(lat0 * rad) * Math.cos((lon - lon0) * rad)
		) / rad
	);
}

test('the readout matches the address and the dataset', async ({ page, isMobile }) => {
	await page.goto('/#map=11.5/-6.25/106.95/30/50');
	await live(page);
	const readout = page.getByRole('region', { name: 'Readout' });
	if (isMobile) await readout.getByRole('button').click();
	const values = readout.getByRole('definition');
	const read = async () => {
		const [lat, lon, zoom, pitch, bearing] = (await values.allTextContents()).map(
			Number.parseFloat
		);
		return { lat, lon, zoom, pitch, bearing };
	};
	await expect.poll(read).toEqual({ lat: -6.25, lon: 106.95, zoom: 11.5, pitch: 50, bearing: 30 });
	if (!isMobile) {
		await page.getByRole('button', { name: 'Zoom in' }).click();
		await expect.poll(() => camera(page)?.zoom).toBe(12.5);
		await expect.poll(read).toEqual(camera(page));
	}

	const near = countries.find((code) => {
		const own = inCountry(code);
		return own.length > 2 && own.length < 9 && own.every((site) => fromStart(site) < 50);
	});
	const far = countries.find((code) => inCountry(code).every((site) => fromStart(site) > 120));
	if (!near || !far) throw new Error('No country on either side of the globe');
	// A new page, which starts with the world view.
	await page.goto('about:blank');
	await page.goto('/');
	await live(page);
	for (const [code, inView] of [
		[near, inCountry(near).length],
		[far, 0]
	] as const) {
		const filter = await openFilter(page);
		await filter.getByRole('combobox', { name: 'Country' }).selectOption(code);
		if (isMobile) {
			await filter.locator('summary').first().click();
			await readout.getByRole('button').click();
		}
		await expect(values.last()).toHaveText(String(inView));
		if (isMobile) await readout.getByRole('button').click();
	}
});

test('the log tells what happened, and keeps the last 50 lines', async ({ page, isMobile }) => {
	await page.goto('/');
	await live(page);
	await openFilter(page);
	await checkbox(page, STATUS_LABEL.planned).check();
	await checkbox(page, STATUS_LABEL.planned).uncheck();
	await page.evaluate((id) => {
		location.hash = `lock=${id}`;
	}, building.id);
	await expect(recordOf(page, building)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(recordOf(page, building)).toHaveCount(0);

	if (isMobile) await filterOf(page).locator('summary').first().click();
	await page.getByRole('region', { name: 'Readout' }).getByRole('button').click();
	const lines = page.getByRole('region', { name: 'Log' }).getByRole('listitem');
	const planned = sites.filter(({ status }) => status === 'planned').length;
	const text = [
		`Source loaded Site index: ${total} sites`,
		'Source loaded Map tiles, OpenFreeMap',
		`Filter ${STATUS_LABEL.planned}: ${count(planned)} sites`,
		`Filter None: ${total} sites`,
		`Locked ${siteTitle(building)}`,
		`Released ${siteTitle(building)}`
	];
	await expect(lines).toHaveText(
		text.map((line) => new RegExp(`\\d\\d:\\d\\d:\\d\\d ${RegExp.escape(line)}$`))
	);

	// On a phone the closed filter hides it from its role.
	const hidden = page.locator('.filter label', { hasText: STATUS_LABEL.planned }).locator('input');
	await hidden.evaluate(async (box: HTMLInputElement) => {
		for (let i = 0; i < 50; i++) {
			box.click();
			// Let Svelte flush the filter state; waiting for a frame would await the map render too.
			const wait = Promise.withResolvers<void>();
			setTimeout(wait.resolve, 0);
			await wait.promise;
		}
	});
	await expect(lines).toHaveCount(50);
	await expect(lines.last()).toContainText('None');
	await expect(lines.first()).toContainText(STATUS_LABEL.planned);
	await expect(lines.last()).toBeInViewport();
});

test('an unknown operator in a link is left out, and the page says so', async ({ page }) => {
	const [known] = countries;
	await page.goto(`/#operator=Nobody&country=${known}`);
	await live(page);
	await expect(filterResult(page)).toHaveText(
		`${count(inCountry(known as string).length)} of ${total} sites`
	);
	expect(linkOf(page).get('operator')).toBeNull();
	await expect(mapStatusOf(page)).toContainText('operator “Nobody”');
	// Without a camera in the link, the map goes where the sites are.
	await expect.poll(() => camera(page)?.zoom).toBeGreaterThan(3);
	await openFilter(page);
	await expect(
		filterOf(page).getByRole('combobox', { name: 'Country' }).locator('option:checked')
	).toContainText(countryName(known as string));
});
