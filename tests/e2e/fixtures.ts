import { readdirSync, readFileSync } from 'node:fs';
import { test as base, expect, type Locator, type Page, type Route } from '@playwright/test';
import type { Facility, Meta, SiteProfile } from '#lib/data/schema.ts';
import { decodeSites, type Site, siteTitle } from '#lib/data/sites.ts';
import { DEFAULT_TILES_URL } from '#lib/map/tiles-url.ts';

export { expect };

const files = new Map<string, unknown>();
function read(file: string) {
	if (!files.has(file)) files.set(file, JSON.parse(readFileSync(`static/data/${file}`, 'utf8')));
	// oxlint-disable-next-line typescript/no-explicit-any -- the callers name the type
	return files.get(file) as any;
}

export const meta: Meta = read('meta.json');
export const sites: Site[] = decodeSites(read('index.json'), read('profile.json') as SiteProfile);
/** Old IDs: the site each was merged into, or null when it left every source. */
export const retired: [id: number, mergedInto: number | null, date: string][] =
	read('index.json').retired;

/** The published record of a site. */
export const facilityOf = ({ id, country }: Site): Facility => {
	const index = read('details-index.json') as Record<string, string> | null;
	const file = index?.[String(id)] ?? `${country}.json`;
	return read(`details/${file}`).find((facility: Facility) => facility.id === id);
};

/** The address of its own page. */
export const pathOf = (site: Site) => `/dc/${facilityOf(site).slug}`;

const TILE_ORIGIN = new URL(DEFAULT_TILES_URL).origin;

/** `down` refuses every request, `no-tiles` answers the TileJSON but no tile. */
type TileHost = { state: 'up' | 'down' | 'no-tiles'; requests: number };

interface Fixtures {
	/** Stands in for the tile provider in every test. */
	tileHost: TileHost;
	/** Errors a test provokes. Any other fails the test. */
	expectedErrors: RegExp | null;
	/** Errors in the console, which include violations of the CSP, and requests to any other host. */
	problems: string[];
}

export const test = base.extend<Fixtures>({
	expectedErrors: [null, { option: true }],
	problems: [
		async ({ context, baseURL, expectedErrors }, use) => {
			const problems: string[] = [];
			const note = (error: string) => {
				if (!expectedErrors?.test(error)) problems.push(error);
			};
			context.on('console', (message) => {
				if (message.type() === 'error') note(message.text());
			});
			context.on('weberror', (error) => note(String(error.error())));
			const own = new URL(baseURL as string).origin;
			// Photographs and logos are served from R2 by the Worker; the preview server has none.
			for (const folder of ['photos', 'logos']) {
				await context.route(`${own}/${folder}/**`, (route) =>
					route.fulfill({
						status: 200,
						contentType: 'image/png',
						body: Buffer.from(
							'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
							'base64'
						)
					})
				);
			}
			await context.route(
				(url) =>
					url.protocol.startsWith('http') && url.origin !== own && url.origin !== TILE_ORIGIN,
				(route) => {
					problems.push(`blocked: ${route.request().url()}`);
					return route.abort();
				}
			);
			await use(problems);
			expect(problems).toEqual([]);
		},
		{ auto: true }
	],
	tileHost: [
		async ({ context }, use) => {
			const host: TileHost = { state: 'up', requests: 0 };
			await context.route(`${TILE_ORIGIN}/**`, (route: Route) => {
				host.requests++;
				const cors = { 'access-control-allow-origin': '*' };
				if (host.state === 'down') return route.abort('connectionrefused');
				if (route.request().url() === DEFAULT_TILES_URL) {
					const tiles = [`${TILE_ORIGIN}/{z}/{x}/{y}.pbf`];
					return route.fulfill({
						headers: cors,
						json: { tilejson: '3.0.0', tiles, minzoom: 0, maxzoom: 14 }
					});
				}
				// MapLibre reads an empty answer as a loaded tile without features.
				return route.fulfill({ status: host.state === 'up' ? 204 : 503, headers: cors });
			});
			await use(host);
		},
		{ auto: true }
	]
});

/** Name of the built chunk that holds MapLibre: the one that names its worker. */
export function mapLibraryFile(): string {
	const folder = 'build/_app/immutable/chunks';
	const file = readdirSync(folder).find((name) =>
		readFileSync(`${folder}/${name}`, 'utf8').includes('maplibre-gl-worker')
	);
	if (!file) throw new Error('No MapLibre chunk in build/. Run `pnpm build` first.');
	return file;
}

/** The container that carries `data-status`. */
export const mapOf = (page: Page) => page.locator('.map');
export const live = (page: Page) => expect(mapOf(page)).toHaveAttribute('data-status', 'live');
export const lockId = (page: Page) => linkOf(page).get('lock');

/** What the page says about the map. Search and the record have a `status` of their own. */
export const mapStatusOf = (page: Page) => page.locator('.status[role="status"]');

export const filterOf = (page: Page) => page.getByRole('region', { name: 'Filter', exact: true });
/** `158 of 6,014 sites`. A phone hides it while a record is open. */
export const filterResult = (page: Page) => page.locator('.filter .result');
export const searchOf = (page: Page) => page.getByRole('dialog', { name: 'Search' });
export const searchButton = (page: Page) => page.getByRole('button', { name: /^Search/ });

/** Small screens start with the filter closed. */
export async function openFilter(page: Page) {
	const filter = filterOf(page);
	const choices = filter.locator('fieldset').first();
	if (!(await choices.isVisible())) await filter.locator('summary').first().click();
	await expect(choices).toBeVisible();
	const extra = filter.locator('details.extra');
	if (
		(await extra.count()) > 0 &&
		!(await extra.evaluate((element) => (element as HTMLDetailsElement).open))
	) {
		await extra.locator('summary').click();
	}
	return filter;
}

/** The browser of a visitor without WebGL2. */
export const withoutWebGL2 = (page: Page) =>
	page.addInitScript(() => {
		const { getContext } = HTMLCanvasElement.prototype;
		HTMLCanvasElement.prototype.getContext = function (
			this: HTMLCanvasElement,
			...args: unknown[]
		) {
			return args[0] === 'webgl2' ? null : Reflect.apply(getContext, this, args);
		} as typeof getContext;
	});

export const canvasOf = (page: Page) =>
	page.getByRole('region', { name: 'World map of data centers' });

export interface Camera {
	zoom: number;
	lat: number;
	lon: number;
	bearing: number;
	pitch: number;
}

/** The state in the address: `map`, `lock` and the filter. */
export const linkOf = (page: Page) => new URLSearchParams(new URL(page.url()).hash.slice(1));

/** The camera when it last came to rest: nothing is written while it moves. */
export function camera(page: Page): Camera | null {
	const [zoom, lat, lon, bearing = 0, pitch = 0] =
		linkOf(page).get('map')?.split('/').map(Number) ?? [];
	return zoom === undefined || lat === undefined || lon === undefined
		? null
		: { zoom, lat, lon, bearing, pitch };
}

export async function expectCameraOn(
	page: Page,
	{ position: [lon, lat] }: Site,
	[least, most]: [least: number, most: number]
) {
	await expect.poll(() => camera(page)?.zoom).toBeGreaterThanOrEqual(least);
	const at = camera(page);
	expect(at?.zoom).toBeLessThanOrEqual(most);
	// Closer than half a pixel at zoom 10.
	expect(at?.lon).toBeCloseTo(lon, 3);
	expect(at?.lat).toBeCloseTo(lat, 3);
}

/** Zooms at which a building fills its part of the screen. */
export const BUILDING_ZOOM: [number, number] = [14.5, 18];

/** The panel of the selected site. */
export const recordOf = (page: Page, site: Site) =>
	page.getByRole('region', {
		name: `${isExact(site) ? 'Locked' : 'Marked'}: ${siteTitle(site)}`,
		exact: true
	});

const isExact = ({ precision }: Site) => precision === 'building' || precision === 'address';

/** Narrow screens show a sheet that peeks, others the whole record. */
export async function expandRecord(record: Locator) {
	await expect(record).toBeVisible();
	const toggle = record.getByRole('button', { name: 'Record', exact: true });
	if (await toggle.isVisible()) await toggle.click();
	await expect(record.getByRole('button', { name: 'Copy link' })).toBeVisible();
}

/** A flat camera that shows `position` this many pixels right of the screen's center. */
export function cameraBeside([lon, lat]: Site['position'], zoom: number, pixels: number): string {
	return `/#map=${zoom}/${lat}/${lon - (pixels * 360) / (512 * 2 ** zoom)}/0/0`;
}

const cursorOf = (page: Page) => canvasOf(page).evaluate((canvas) => canvas.style.cursor);

/** Waits until there is a marker at this place on the screen, or none. The cursor tells. */
export async function expectMarkerAt(page: Page, x: number, y: number, there = true) {
	let nudge = 0;
	await expect
		.poll(async () => {
			nudge = 1 - nudge;
			await page.mouse.move(x + nudge, y);
			return cursorOf(page);
		})
		.toBe(there ? 'pointer' : '');
}

/** Clicks or taps the marker drawn this many pixels right of the screen's center. */
export async function pressMarker(page: Page, pixels: number, isMobile: boolean) {
	const box = await mapOf(page).boundingBox();
	if (!box) throw new Error('The map has no size');
	const x = box.x + box.width / 2 + pixels;
	const y = box.y + box.height / 2;
	// Symbols are placed a few frames after `live`.
	await expectMarkerAt(page, x, y);
	if (isMobile) await page.touchscreen.tap(x, y);
	else await page.mouse.click(x, y);
}

const degreesApart = (a: Site['position'], b: Site['position']) =>
	Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]);

/** The first of `candidates` with nothing else within `degrees`. */
export function alone(candidates: Site[], degrees: number): Site {
	const found = candidates.find((site) =>
		sites.every(({ position }) => {
			const distance = degreesApart(site.position, position);
			return distance === 0 || distance > degrees;
		})
	);
	if (!found) throw new Error('The dataset has no such site');
	return found;
}

/** A mapped building with much on record, an operator with another site, and nothing else around. */
const operatorCounts = new Map<string, number>();
for (const { operator } of sites)
	if (operator) operatorCounts.set(operator, (operatorCounts.get(operator) ?? 0) + 1);
export const building = alone(
	sites.filter((site) => {
		if (site.precision !== 'building') return false;
		if (!site.operator || (operatorCounts.get(site.operator) ?? 0) < 2) return false;
		const { name, operator, address, footprint } = facilityOf(site);
		return name.length > 1 && operator.length > 0 && address.length > 0 && footprint;
	}),
	0.1
);
