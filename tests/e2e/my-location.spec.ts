import { camera, expect, live, mapOf, test } from './fixtures.ts';

type LocationProbe = {
	calls: number;
	options: PositionOptions | null;
	resolve?: () => void;
};

const probe = (page: Parameters<typeof live>[0]) =>
	page.evaluate(
		() => (globalThis as unknown as { __location: LocationProbe }).__location as LocationProbe
	);

test('my location is off by default, asks on click, and can be hidden', async ({ page }) => {
	await page.addInitScript(() => {
		const state: LocationProbe = { calls: 0, options: null };
		state.resolve = () => {};
		(
			globalThis as unknown as {
				__location: LocationProbe;
			}
		).__location = state;
		Object.defineProperty(navigator, 'geolocation', {
			configurable: true,
			value: {
				getCurrentPosition(
					success: (position: GeolocationPosition) => void,
					_error?: (error: GeolocationPositionError) => void,
					options?: PositionOptions
				) {
					state.calls++;
					state.options = options ?? null;
					state.resolve = () =>
						success({
							coords: { latitude: 52.52, longitude: 13.405 },
							timestamp: Date.now()
						} as GeolocationPosition);
				},
				watchPosition() {
					state.calls += 100;
					return 1;
				},
				clearWatch() {}
			}
		});
	});

	await page.goto('/');
	await live(page);
	const button = page.getByRole('button', { name: 'My location' });
	await expect(button).toHaveAttribute('aria-pressed', 'false');
	await expect(mapOf(page)).toHaveAttribute('data-location', 'false');
	expect((await probe(page)).calls).toBe(0);

	await button.click();
	await expect(button).toHaveAttribute('aria-busy', 'true');
	await expect.poll(async () => (await probe(page)).calls).toBe(1);
	expect((await probe(page)).options).toMatchObject({
		enableHighAccuracy: true,
		maximumAge: 0
	});

	await page.evaluate(() =>
		(globalThis as unknown as { __location: LocationProbe }).__location.resolve?.()
	);
	await expect(button).not.toHaveAttribute('aria-busy', 'true');
	await expect(button).toHaveAttribute('aria-pressed', 'true');
	await expect(mapOf(page)).toHaveAttribute('data-location', 'true');
	const nearby = page.getByRole('region', { name: 'Sites near you' });
	await expect(nearby).toBeVisible();
	await expect(nearby.getByRole('listitem').first()).toBeVisible();
	await expect.poll(() => camera(page)?.zoom ?? 0).toBeGreaterThanOrEqual(15);
	const at = camera(page);
	expect(at?.lat).toBeCloseTo(52.52, 1);
	expect(at?.lon).toBeCloseTo(13.405, 1);

	await button.click();
	await expect(button).toHaveAttribute('aria-pressed', 'false');
	await expect(mapOf(page)).toHaveAttribute('data-location', 'false');
	await expect(nearby).toHaveCount(0);
	expect((await probe(page)).calls).toBe(1);
});

test('a denied location permission stays off and names the recovery', async ({ page }) => {
	await page.addInitScript(() => {
		Object.defineProperty(navigator, 'geolocation', {
			configurable: true,
			value: {
				getCurrentPosition(_success: PositionCallback, error?: PositionErrorCallback | null) {
					error?.({
						code: 1,
						message: 'Permission denied',
						PERMISSION_DENIED: 1,
						POSITION_UNAVAILABLE: 2,
						TIMEOUT: 3
					} as GeolocationPositionError);
				}
			}
		});
	});

	await page.goto('/');
	await live(page);
	const button = page.getByRole('button', { name: 'My location' });
	await button.click();
	await expect(page.getByText('Location permission denied.', { exact: true })).toBeVisible();
	await expect(
		page.getByText('Allow location access in the browser settings, then try again.', {
			exact: true
		})
	).toBeVisible();
	await expect(button).toHaveAttribute('aria-pressed', 'false');
	await expect(mapOf(page)).toHaveAttribute('data-location', 'false');
});
