import { nearbySites } from '#lib/facility/nearby.ts';
import { count } from '#lib/hud/count.ts';
import {
	camera,
	expect,
	filterResult,
	linkOf,
	live,
	mapOf,
	recordOf,
	sites,
	test
} from './fixtures.ts';

test('a cluster opens an inspector and its zoom action closes it', async ({ page, isMobile }) => {
	await page.goto('/#map=2/39/-77.5/0/0');
	await live(page);
	const box = await mapOf(page).boundingBox();
	if (!box) throw new Error('The map has no box');
	if (isMobile) await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
	else await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

	const panel = page.locator('.record');
	await expect(panel).toBeVisible();
	await expect(panel.getByRole('heading', { level: 2 })).toContainText('sites in this cluster');
	await expect(panel).toContainText(/MW known across|No capacity published/);
	await expect(panel.getByRole('heading', { name: 'Operators' })).toBeVisible();
	await expect(panel.getByRole('button', { name: 'Show in list' })).toBeVisible();
	const before = camera(page)?.zoom ?? 0;
	await panel.getByRole('button', { name: 'Zoom into cluster' }).click();
	await expect(panel).toHaveCount(0);
	await expect.poll(() => camera(page)?.zoom ?? 0).toBeGreaterThan(before + 1);
});

test('the year timeline filters cumulatively and keeps unknown years separate', async ({
	page
}) => {
	await page.goto('/');
	await live(page);
	const timeline = page.getByRole('region', { name: 'Year built timeline' });
	await expect(timeline).toBeVisible();
	const known = sites.filter(({ yearBuilt }) => yearBuilt != null).length;
	const unknown = sites.length - known;
	await expect(timeline).toContainText(`${count(unknown)} no year`);
	await timeline.getByRole('slider', { name: 'Built by' }).evaluate((element) => {
		const input = element as HTMLInputElement;
		input.value = '2000';
		input.dispatchEvent(new Event('input', { bubbles: true }));
	});
	await expect.poll(() => linkOf(page).get('built')).toBe('2000');
	const expected = sites.filter(({ yearBuilt }) => yearBuilt != null && yearBuilt <= 2000).length;
	await expect(filterResult(page)).toHaveText(`${count(expected)} of ${count(sites.length)} sites`);
	await expect(timeline).toContainText(`${count(expected)} sites`);
	await expect(timeline).toContainText(`${count(unknown)} no year`);
	await timeline.getByRole('button', { name: 'Clear year filter' }).click();
	await expect.poll(() => linkOf(page).get('built')).toBeNull();
	await expect(filterResult(page)).toHaveText(`${count(sites.length)} sites`);

	await timeline.getByRole('button', { name: 'Play year playback' }).click();
	await expect(timeline.getByRole('button', { name: 'Pause year playback' })).toBeVisible();
	await expect.poll(() => linkOf(page).get('built')).not.toBeNull();
	await timeline.getByRole('button', { name: 'Pause year playback' }).click();
});

test('a locked exact site shows nearby relations and a city site does not', async ({ page }) => {
	const target = sites.find(
		(site) => site.precision === 'building' && nearbySites(sites, site).length > 0
	);
	if (!target) throw new Error('No building with a nearby site');
	await page.goto(`/#lock=${target.id}`);
	await live(page);
	await expect(recordOf(page, target)).toBeVisible();
	await expect
		.poll(() => mapOf(page).getAttribute('data-relations'))
		.toBe(String(nearbySites(sites, target).length));

	const city = sites.find(({ precision }) => precision === 'city');
	if (!city) throw new Error('No city site');
	await page.goto(`/#lock=${city.id}`);
	await expect(recordOf(page, city)).toBeVisible();
	await expect.poll(() => mapOf(page).getAttribute('data-relations')).toBe('0');
});

test('performance mode lowers quality, shows FPS only then, and is remembered', async ({
	page,
	isMobile
}) => {
	await page.goto('/');
	await live(page);
	const button = page.getByRole('button', { name: 'Performance mode' });
	await expect(button).toHaveAttribute('aria-pressed', 'false');
	await expect(page.locator('.readout .fps')).toHaveCount(0);
	await button.click();
	await expect(button).toHaveAttribute('aria-pressed', 'true');
	await expect(mapOf(page)).toHaveAttribute('data-quality', '4');
	await expect(mapOf(page)).toHaveAttribute('data-performance', 'true');
	await expect(page.locator('.readout .fps')).toHaveCount(1);
	if (isMobile) await page.getByRole('region', { name: 'Readout' }).getByRole('button').click();
	await expect(page.locator('.readout .fps')).toBeVisible();

	await page.reload();
	await live(page);
	await expect(page.getByRole('button', { name: 'Performance mode' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
	await expect(mapOf(page)).toHaveAttribute('data-quality', '4');
	await page.getByRole('button', { name: 'Performance mode' }).click();
	await expect(mapOf(page)).toHaveAttribute('data-quality', '0');
	await expect(page.locator('.readout .fps')).toHaveCount(0);
});
