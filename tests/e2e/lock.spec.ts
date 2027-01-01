import type { Page } from '@playwright/test';
import { type Site, siteTitle } from '#lib/data/sites.ts';
import {
	alone,
	BUILDING_ZOOM,
	building,
	camera,
	cameraBeside,
	canvasOf,
	expandRecord,
	expect,
	expectCameraOn,
	facilityOf,
	pathOf,
	linkOf,
	live,
	lockId,
	mapOf,
	mapStatusOf,
	openFilter,
	pressMarker,
	recordOf,
	retired,
	sites,
	test
} from './fixtures.ts';

const sharing = new Map<string, Site[]>();
for (const site of sites) {
	const at = site.position.join();
	sharing.set(at, [...(sharing.get(at) ?? []), site]);
}
const sharedBy = ({ position }: Site) => sharing.get(position.join()) ?? [];
const cities = sites.filter(({ precision }) => precision === 'city');
const loneCity = alone(
	cities.filter((site) => sharedBy(site).length === 1 && !facilityOf(site).address.length),
	0.1
);
/** Several sites published at the same city point: one marker with a number. */
const cityGroup = alone(
	cities.filter((site) => sharedBy(site).length >= 3),
	0.02
);

/** When each bar over a value is gone, in milliseconds after it was asked for. */
const barsOf = (page: Page) => page.evaluate(() => (window as unknown as { bars: number[] }).bars);
const watchBars = (page: Page) =>
	page.addInitScript(() => {
		const bars: number[] = [];
		Object.assign(window, { bars });
		const { animate } = Element.prototype;
		Element.prototype.animate = function (keyframes, options) {
			if (typeof options === 'object' && options.pseudoElement === '::after') {
				bars.push(Number(options.delay ?? 0) + Number(options.duration));
			}
			return animate.call(this, keyframes, options);
		};
	});

/** An empty place on the map, clear of every panel. */
async function pressMap(page: Page, isMobile: boolean) {
	const box = await canvasOf(page).boundingBox();
	const position = { x: (box?.width ?? 0) * 0.3, y: (box?.height ?? 0) * 0.2 };
	if (isMobile) await canvasOf(page).tap({ position });
	else await canvasOf(page).click({ position });
}

test('a building is locked, orbited and released', async ({ page, isMobile }) => {
	await watchBars(page);
	await page.goto(cameraBeside(building.position, 11, 90));
	await live(page);
	await pressMarker(page, 90, isMobile);

	const record = recordOf(page, building);
	await expandRecord(record);
	expect(lockId(page)).toBe(String(building.id));

	const facility = facilityOf(building);
	for (const [label, [claim]] of [
		['Name', facility.name],
		['Operator', facility.operator],
		['Address', facility.address]
	] as const) {
		const row = record.locator('dl > div').filter({ has: page.getByText(label, { exact: true }) });
		await expect(row.locator('.value').first()).toHaveText(claim?.value as string);
	}
	await expect(record.getByRole('link', { name: /, source$/ })).toHaveCount(0);
	const bars = await barsOf(page);
	expect(bars.length).toBeGreaterThan(3);
	expect(Math.max(...bars)).toBeLessThanOrEqual(700);

	const start = record.getByRole('button', { name: 'Start orbit' });
	const pause = record.getByRole('button', { name: 'Pause orbit' });
	await expect(pause).toBeVisible();
	await expectCameraOn(page, building, BUILDING_ZOOM);
	expect(camera(page)).toMatchObject({ bearing: 0, pitch: 62 });
	// The address already told the destination. The brackets close on arrival.
	await expect(mapOf(page).locator('.map-reticle')).toHaveClass(/closed/);

	// Any input stops it. The address then tells how far it got.
	await pressMap(page, isMobile);
	await expect(start).toBeVisible();
	await expect.poll(() => camera(page)?.bearing).toBeGreaterThan(0);

	// Clockwise, and by command.
	const before = camera(page)?.bearing ?? 0;
	await expect(async () => {
		await start.click();
		await pause.click();
		await expect(start).toBeVisible();
		expect(camera(page)?.bearing).toBeGreaterThan(before + 1);
	}).toPass();

	await page.keyboard.press('Escape');
	await expect(record).toHaveCount(0);
	expect(lockId(page)).toBeNull();
	await expect(canvasOf(page)).toBeFocused();
	// The picture does not move. The site was clear of the panels, so it is not in the very center.
	const { lon = 0, lat = 0, zoom } = camera(page) ?? {};
	expect(zoom).toBeGreaterThan(BUILDING_ZOOM[0] - 0.1);
	expect(Math.hypot(lon - building.position[0], lat - building.position[1])).toBeLessThan(0.02);
});

test.describe('shared links', () => {
	test('a link with a camera and a site restores both', async ({ page }) => {
		const [lon, lat] = building.position;
		const view = `16/${lat}/${lon}/30/55`;
		await page.goto(`/#map=${view}&lock=${building.id}`);
		await live(page);
		const record = recordOf(page, building);
		await expandRecord(record);
		// The outline of the building came with the record, and must not move the camera either.
		await expect(record.getByRole('link', { name: 'Page of this site' })).toBeVisible();
		await expect(record.getByRole('button', { name: 'Start orbit' })).toBeVisible();
		expect(linkOf(page).get('map')).toBe(view);
		expect(lockId(page)).toBe(String(building.id));
	});

	test('a link with only a site flies there', async ({ page }) => {
		await page.goto(`/#lock=${building.id}`);
		await expect(recordOf(page, building)).toBeVisible();
		await expectCameraOn(page, building, BUILDING_ZOOM);
		expect(lockId(page)).toBe(String(building.id));
	});

	test('another link in the same tab goes to the other site', async ({ page }) => {
		await page.goto(`/#lock=${building.id}`);
		await expect(recordOf(page, building)).toBeVisible();
		// Until it is there, the flight writes to the address too.
		await expect(mapOf(page).locator('.map-reticle')).toHaveClass(/closed/);
		const locks = new Set<string | null>();
		const latitudes = new Set<number>();
		page.on('framenavigated', (frame) => {
			const link = new URLSearchParams(new URL(frame.url()).hash.slice(1));
			locks.add(link.get('lock'));
			const latitude = link.get('map')?.split('/')[1];
			if (latitude) latitudes.add(Math.round(Number(latitude)));
		});
		await page.goto(`/#lock=${loneCity.id}`);
		await expect(recordOf(page, loneCity)).toBeVisible();
		await expect(page.locator('.record')).toHaveCount(1);
		// Bug: the first site and its camera were in the new address for a moment.
		expect(locks).toEqual(new Set([String(loneCity.id)]));
		expect(latitudes).toEqual(new Set([Math.round(loneCity.position[1])]));
	});

	// Bug: the camera of the first site counted as part of the second link, and the map stayed there.
	test('a camera written before the page hears of a new link is not part of it', async ({
		page
	}) => {
		await page.goto(`/#lock=${building.id}`);
		await expect(recordOf(page, building)).toBeVisible();
		await expect.poll(() => camera(page)).not.toBeNull();
		await page.evaluate((lock) => {
			const old = new URLSearchParams(location.hash.slice(1)).get('map');
			location.hash = `lock=${lock}`;
			history.replaceState(history.state, '', `#lock=${lock}&map=${old}`);
		}, loneCity.id);
		await expect(recordOf(page, loneCity)).toBeVisible();
		await expect.poll(() => camera(page)?.lat).toBeCloseTo(loneCity.position[1], 1);
	});

	// Bug: the site came from the second address and the camera from the first.
	test('of two addresses while the sites load, the last one counts', async ({ page }) => {
		const { promise: asked, resolve: release } = Promise.withResolvers<void>();
		await page.route('**/data/index.json', async (route) => {
			await asked;
			await route.continue();
		});
		await page.goto(`/#map=11.5/-6.25/106.95/0/62&lock=${loneCity.id}`);
		await expect(page.locator('.map canvas')).toBeVisible();
		await page.goto(`/#lock=${building.id}`);
		release();
		await expect(recordOf(page, building)).toBeVisible();
		await expectCameraOn(page, building, BUILDING_ZOOM);
	});

	test('an old link leads to the merged site, or says what became of it', async ({ page }) => {
		const [merged] = retired.filter(([, into]) => into !== null);
		const [removed] = retired.filter(([, into]) => into === null);
		const heir = sites.find(({ id }) => id === merged?.[1]);
		if (!merged || !removed || !heir) throw new Error('No retired ID of each kind');
		const unknown = Math.max(...sites.map(({ id }) => id)) + 1_000_000;
		const view = '11.5/-6.25/106.95/0/62';
		const notice = mapStatusOf(page);

		await page.goto(`/#map=${view}&lock=${unknown}`);
		await live(page);
		await expect(notice).toContainText('Site not found.');
		await expect(notice).toContainText(String(unknown));
		expect(lockId(page)).toBeNull();
		expect(linkOf(page).get('map')).toBe(view);
		await expect(page.locator('.record')).toHaveCount(0);
		await notice.getByRole('button', { name: 'Dismiss' }).click();
		await expect(notice).toBeEmpty();

		await page.goto(`/#lock=${removed[0]}`);
		await expect(notice).toContainText('Site no longer listed.');
		await expect(notice).toContainText(removed[2]);
		expect(lockId(page)).toBeNull();

		await page.goto(`/#lock=${merged[0]}`);
		await expect(recordOf(page, heir)).toBeVisible();
		expect(lockId(page)).toBe(String(heir.id));
		await expect(notice).toBeEmpty();
	});

	test('a link copied during the orbit has the camera of that moment', async ({ page }) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator.clipboard, 'writeText', {
				value: async (text: string) => Object.assign(window, { copied: text })
			});
		});
		await page.goto(`/#lock=${building.id}`);
		const record = recordOf(page, building);
		await expandRecord(record);
		await expect(mapOf(page).locator('.map-reticle')).toHaveClass(/closed/);
		const copy = async () => {
			await record.getByRole('button', { name: 'Copy link' }).click();
			await expect(record.getByText('Link to this view copied.')).toBeVisible();
			const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
			const params = new URLSearchParams(new URL(copied).hash.slice(1));
			expect(params.get('lock')).toBe(String(building.id));
			return Number(params.get('map')?.split('/')[3]);
		};
		const first = await copy();
		await expect.poll(copy).toBeGreaterThan(first + 1);
		await expect(record.getByRole('button', { name: 'Pause orbit' })).toBeVisible();
	});
});

test('a copied link shows the card of the site in a chat and opens the map in a browser', async ({
	page,
	request
}) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator.clipboard, 'writeText', {
			value: async (text: string) => Object.assign(window, { copied: text })
		});
	});
	const [lon, lat] = building.position;
	const state = `#map=16.5/${lat}/${lon}/43.9/62&lock=${building.id}`;
	await page.goto(`/${state}`);
	const record = recordOf(page, building);
	await expandRecord(record);
	await record.getByRole('button', { name: 'Copy link' }).click();
	await expect(record.getByText('Link to this view copied.')).toBeVisible();
	const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
	const { pathname, search, hash } = new URL(copied);
	expect(pathname + search).toBe(`${pathOf(building)}?map`);

	const card = `/og/${facilityOf(building).slug}.webp`;
	const imessage = {
		'sec-fetch-dest': 'document',
		'user-agent': 'Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0'
	};
	for (const headers of [{ 'user-agent': 'WhatsApp/2.23.20.0' }, imessage]) {
		const answer = await request.get(pathname + search, { headers, maxRedirects: 0 });
		expect(answer.status()).toBe(200);
		expect(await answer.text()).toMatch(
			new RegExp(`<meta property="og:image" content="[^"]*${card}"`)
		);
	}

	await page.goto(copied);
	expect(new URL(page.url()).pathname).toBe('/');
	expect(new URL(page.url()).hash).toBe(hash);
	await live(page);
	await expect(recordOf(page, building)).toBeVisible();

	// Without the mark it is the address of the page.
	await page.goto(pathname);
	expect(new URL(page.url()).pathname).toBe(pathname);
});

test('a city-level site is marked, not locked', async ({ page, isMobile }) => {
	await page.goto(cameraBeside(loneCity.position, 7, 90));
	await live(page);
	await pressMarker(page, 90, isMobile);

	const record = recordOf(page, loneCity);
	await expect(
		record.getByText('City-level location. Exact building not published.')
	).toBeVisible();
	await expandRecord(record);
	await expect(record.getByRole('button', { name: /orbit/ })).toHaveCount(0);
	expect(lockId(page)).toBe(String(loneCity.id));
	await expectCameraOn(page, loneCity, [10, 10]);
});

test('a point shared by several sites lists them all', async ({ page, isMobile }) => {
	const members = sharedBy(cityGroup);
	await page.goto(cameraBeside(cityGroup.position, 7, 90));
	await live(page);
	await pressMarker(page, 90, isMobile);

	const list = page.getByRole('region', { name: `${members.length} sites at one city point` });
	const rows = list.getByRole('listitem');
	await expect(rows).toHaveCount(members.length);
	const titles = await rows.locator('.title').allTextContents();
	expect(titles.sort()).toEqual(members.map(siteTitle).sort());
	// Beside the point, which stands in the middle of what the list leaves free.
	await expect.poll(() => camera(page)?.zoom).toBe(10);
	expect(lockId(page)).toBeNull();

	const [chosen] = members.filter(
		(site) => members.filter((other) => siteTitle(other) === siteTitle(site)).length === 1
	);
	if (!chosen) throw new Error('No site of the group has a title of its own');
	const row = rows.filter({ has: page.getByText(siteTitle(chosen), { exact: true }) });
	const record = recordOf(page, chosen);
	if (isMobile) await row.tap();
	else {
		// By keyboard, where the focus has to follow.
		await row.getByRole('button').focus();
		await page.keyboard.press('Enter');
		await expect(record.getByRole('heading', { level: 2 })).toBeFocused();
	}
	await expect(record).toBeVisible();
	await expect(list).toHaveCount(0);
	expect(lockId(page)).toBe(String(chosen.id));
	// Opening the record shifts the camera by a fraction. It stays at the zoom of the point.
	await expect.poll(() => camera(page)?.zoom ?? 0).toBeGreaterThanOrEqual(10);
	await expect.poll(() => camera(page)?.zoom ?? 0).toBeLessThan(11);
});

test('a filter closes the list of a shared point', async ({ page, isMobile }) => {
	test.skip(isMobile, 'Phones show the list in place of the filter');
	await page.goto(cameraBeside(cityGroup.position, 7, 90));
	await live(page);
	await pressMarker(page, 90, isMobile);
	const list = page.getByRole('region', { name: /sites at one city point/ });
	await expect(list).toBeVisible();
	const filter = await openFilter(page);
	await filter.getByRole('checkbox', { name: /^Planned/ }).check();
	await expect(list).toHaveCount(0);
});

test('several sites in one building can all be opened', async ({ page, isMobile }) => {
	const [first] = sites.filter(
		(site) =>
			site.precision === 'address' &&
			sharedBy(site).length >= 3 &&
			sharedBy(site).every(({ precision }) => precision === 'address')
	);
	if (!first) throw new Error('No exact point is shared');
	const members = sharedBy(first);
	const last = members.at(-1) as Site;
	await page.goto(cameraBeside(first.position, 15, 90));
	await live(page);
	await pressMarker(page, 90, isMobile);

	const list = page.getByRole('region', { name: `${members.length} sites at one address` });
	await expect(list.getByRole('listitem')).toHaveCount(members.length);
	await list.getByRole('button', { name: siteTitle(last) }).click();
	await expect(recordOf(page, last).getByRole('heading', { level: 2 })).toContainText('Locked');
	expect(lockId(page)).toBe(String(last.id));

	await page.getByRole('button', { name: `Back to ${members.length} sites` }).click();
	await expect(list).toBeVisible();
	expect(lockId(page)).toBeNull();
});

test('a phone can be turned while a building is locked', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Only phones turn');
	await page.goto(`/#lock=${building.id}`);
	const record = recordOf(page, building);
	await expandRecord(record);
	const pause = record.getByRole('button', { name: 'Pause orbit' });
	for (const [width, height] of [
		[844, 390],
		[390, 844]
	] as const) {
		await page.setViewportSize({ width, height });
		await expect(pause).toBeVisible();
	}
	await pause.click();
	// The address is written when the orbit stops, and only from a camera that is somewhere.
	await expectCameraOn(page, building, BUILDING_ZOOM);
});

test('the list of a shared point leaves its marker in view', async ({ page, isMobile }) => {
	test.skip(!isMobile, 'Wide screens show the list beside the map');
	const [crowded] = cities.toSorted((a, b) => sharedBy(b).length - sharedBy(a).length);
	if (!crowded) throw new Error('No city-level site');
	await page.goto(cameraBeside(crowded.position, 7, 90));
	await live(page);
	await pressMarker(page, 90, isMobile);
	await expect.poll(() => camera(page)?.zoom).toBe(10);
	const list = await page.getByRole('region', { name: /sites at one/ }).boundingBox();
	const masthead = await page.getByRole('banner').boundingBox();
	const top = masthead?.height ?? 0;
	const middle = { x: (list?.width ?? 0) / 2, y: (top + (list?.y ?? 0)) / 2 };
	// The cursor tells that there is a marker.
	await expect
		.poll(async () => {
			await page.mouse.move(middle.x + 1, middle.y);
			await page.mouse.move(middle.x, middle.y);
			return canvasOf(page).evaluate((canvas) => canvas.style.cursor);
		})
		.toBe('pointer');
});

test('a site is found, read and released by keyboard', async ({ page, isMobile }) => {
	test.skip(isMobile, 'Keyboards belong to the desktop project');
	await page.goto(cameraBeside(building.position, 11, 90));
	await live(page);
	// The search comes first.
	await page.keyboard.press('Tab');
	await page.keyboard.press('Tab');
	await expect(canvasOf(page)).toBeFocused();

	const record = recordOf(page, building);
	// Markers can be found a few frames after `live`.
	await expect(async () => {
		await page.keyboard.press('Enter');
		await expect(record).toBeVisible({ timeout: 2000 });
	}).toPass();
	await expect(record.getByRole('heading', { level: 2 })).toBeFocused();
	await expect(record.getByRole('link', { name: 'Page of this site' })).toBeVisible();

	const all = await page.evaluate(() => {
		const elements = [
			...document.querySelectorAll('canvas, a[href], button, summary, input, select')
		];
		const waiting = new Set(
			elements.filter((element) => element.checkVisibility() && !element.matches(':disabled'))
		);
		const hidden: string[] = [];
		const nameOf = (element: Element) => element.ariaLabel ?? element.textContent?.trim() ?? '';
		document.addEventListener('focusin', ({ target }) => {
			const element = target as Element;
			waiting.delete(element);
			const { outlineStyle, outlineWidth } = getComputedStyle(element);
			if (outlineStyle !== 'solid' || outlineWidth !== '2px') hidden.push(nameOf(element));
		});
		Object.assign(window, {
			tour: () => ({ missed: [...waiting].map(nameOf), withoutRing: hidden })
		});
		return waiting.size;
	});
	// Once around the page, with a step to spare for leaving the document.
	for (let i = 0; i < all + 2; i++) await page.keyboard.press('Tab');
	expect(await page.evaluate(() => (window as unknown as { tour(): unknown }).tour())).toEqual({
		missed: [],
		withoutRing: []
	});

	const pause = record.getByRole('button', { name: 'Pause orbit' });
	await expect(pause).toBeVisible();
	await pause.focus();
	await page.keyboard.press('Enter');
	await expect(record.getByRole('button', { name: 'Start orbit' })).toBeFocused();

	await page.keyboard.press('Escape');
	await expect(record).toHaveCount(0);
	await expect(canvasOf(page)).toBeFocused();
	expect(lockId(page)).toBeNull();
});

/** Measured in the page, from the next click until the address has another zoom. */
const millisecondsToNewZoom = (page: Page) =>
	page.evaluate(() => {
		const { promise, resolve } = Promise.withResolvers<number>();
		const zoom = () => location.hash.match(/map=([\d.]+)/)?.[1];
		const before = zoom();
		let start = 0;
		let clicked = false;
		const replace = history.replaceState.bind(history);
		// Before the map sees the click. Reading the clock inside the address write also
		// measures the cut rather than a throttled browser timer.
		addEventListener(
			'click',
			() => {
				clicked = true;
				start = performance.now();
			},
			{ once: true, capture: true }
		);
		history.replaceState = (...args) => {
			replace(...args);
			if (!clicked || zoom() === before) return;
			history.replaceState = replace;
			resolve(performance.now() - start);
		};
		return promise;
	});

test.describe('with reduced motion', () => {
	test.use({ contextOptions: { reducedMotion: 'reduce' } });

	test('the camera cuts, nothing turns and no bars wipe', async ({ page, isMobile }) => {
		await watchBars(page);
		await page.goto(cameraBeside(building.position, 11, 90));
		await live(page);

		// The shortest flight takes 1800 ms and reaches the address at its end.
		const cut = millisecondsToNewZoom(page);
		await pressMarker(page, 90, isMobile);
		expect(await cut).toBeLessThan(1500);
		const record = recordOf(page, building);
		await expandRecord(record);
		await expect(record.getByRole('link', { name: 'Page of this site' })).toBeVisible();
		await expectCameraOn(page, building, BUILDING_ZOOM);
		await expect(record.getByRole('button', { name: 'Start orbit' })).toBeVisible();
		expect(camera(page)?.bearing).toBe(0);
		expect(await barsOf(page)).toEqual([]);

		const cutBack = millisecondsToNewZoom(page);
		await page.getByRole('button', { name: 'World view' }).click();
		expect(await cutBack).toBeLessThan(1500);
		expect(camera(page)?.zoom).toBeLessThan(4);
	});
});
