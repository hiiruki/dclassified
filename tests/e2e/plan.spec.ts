import {
	building,
	camera,
	expect,
	expandRecord,
	linkOf,
	live,
	mapOf,
	recordOf,
	test
} from './fixtures.ts';

const planBox = (page: Parameters<typeof mapOf>[0]) =>
	page.locator('.display').getByRole('checkbox', { name: '2D flat map' });

async function openDisplay(page: Parameters<typeof mapOf>[0]) {
	await page.locator('.display summary').click();
}

test('the flat map shows the far side of the globe too, and the globe comes back', async ({
	page,
	isMobile
}) => {
	test.skip(isMobile, 'A phone has no room for the whole flat map');
	await page.goto('/');
	await live(page);
	const values = page.locator('.readout dd');
	const inView = async () => Number((await values.last().textContent())?.replace(/\D/g, ''));
	await expect.poll(inView).toBeGreaterThan(0);
	const onGlobe = await inView();

	await openDisplay(page);
	await planBox(page).check();
	await expect.poll(inView).toBeGreaterThan(onGlobe);
	const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
	await expect
		.poll(() => camera(page)?.zoom)
		.toBeCloseTo(Math.log2(Math.max(width, height) / 512), 1);

	await planBox(page).uncheck();
	await expect.poll(inView).toBe(onGlobe);
});

test('the flat map stays flat up close, keeps it in the address, and restores 3D', async ({
	page
}) => {
	await page.goto('/#map=16.5/37.75069/-25.58196/41/62');
	await live(page);
	await openDisplay(page);
	const plan = planBox(page);
	await expect(plan).not.toBeChecked();
	await expect(mapOf(page)).toHaveAttribute('data-flat', 'false');

	await plan.check();
	await expect(plan).toBeChecked();
	await expect(mapOf(page)).toHaveAttribute('data-flat', 'true');
	await expect.poll(() => linkOf(page).get('flat')).toBe('1');
	await expect.poll(() => camera(page)?.pitch).toBe(0);
	await expect.poll(() => camera(page)?.bearing).toBe(0);

	// Rotation keys cannot tilt or turn it.
	await page.locator('.maplibregl-canvas').focus();
	await page.keyboard.press('Shift+ArrowRight');
	await page.keyboard.press('Shift+ArrowUp');
	await expect.poll(() => camera(page)?.pitch).toBe(0);
	await expect.poll(() => camera(page)?.bearing).toBe(0);

	await page.reload();
	await live(page);
	await openDisplay(page);
	await expect(planBox(page)).toBeChecked();
	await expect(mapOf(page)).toHaveAttribute('data-flat', 'true');
	expect(camera(page)?.pitch).toBe(0);

	await planBox(page).uncheck();
	await expect.poll(() => linkOf(page).get('flat')).toBeNull();
	await expect(mapOf(page)).toHaveAttribute('data-flat', 'false');
	await expect.poll(() => camera(page)?.pitch ?? 0).toBeGreaterThan(0);
});

test('a flat link locks a site without an orbit', async ({ page }) => {
	const [lon, lat] = building.position;
	await page.goto(`/#flat=1&map=16/${lat}/${lon}&lock=${building.id}`);
	await live(page);
	await expect(mapOf(page)).toHaveAttribute('data-flat', 'true');
	expect(linkOf(page).get('flat')).toBe('1');
	expect(camera(page)?.pitch).toBe(0);
	expect(camera(page)?.bearing).toBe(0);
	const record = recordOf(page, building);
	await expandRecord(record);
	await expect(record.getByRole('button', { name: /orbit/i })).toHaveCount(0);
});

test('the flat view survives the list round trip', async ({ page }) => {
	await page.goto('/#map=16.5/37.75069/-25.58196');
	await live(page);
	await openDisplay(page);
	await planBox(page).check();
	await expect.poll(() => linkOf(page).get('flat')).toBe('1');
	await page.getByRole('button', { name: 'Open visible sites in list' }).click();
	await expect(page).toHaveURL(/\/list#.*flat=1/);
	const back = page.getByRole('link', { name: 'Open on map' });
	await expect(back).toHaveAttribute('href', /flat=1/);
	await back.click();
	await live(page);
	await expect(mapOf(page)).toHaveAttribute('data-flat', 'true');
	expect(linkOf(page).get('flat')).toBe('1');
});
