import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { STATUS_LABEL } from '#lib/data/labels.ts';
import { type Facility, PRECISIONS, STATUSES } from '#lib/data/schema.ts';
import { count } from '#lib/hud/count.ts';
import {
	building,
	expandRecord,
	expect,
	facilityOf,
	filterResult,
	linkOf,
	live,
	lockId,
	meta,
	pathOf,
	recordOf,
	retired,
	sites,
	test
} from './fixtures.ts';

const ids: { id: number; slug: string }[] = JSON.parse(readFileSync('data/ids.json', 'utf8'));
const slugOf = (id: number) => ids.find((entry) => entry.id === id)?.slug;
const total = count(sites.length);
const ofOperator = sites.filter(({ operator }) => operator === building.operator).length;
/** A mapper marks what is planned or being built. That a site operates is only the lack of that. */
const statusText = ({ value, source }: Facility['status'][number]) => ({
	source,
	value:
		value === 'operating' && new URL(source).hostname.endsWith('openstreetmap.org')
			? 'Operating, as far as mapped'
			: STATUS_LABEL[value]
});
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const robots = (page: Page) => page.locator('meta[name="robots"]');

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('the page of a building has its record, outline and links', async ({ page }) => {
		const facility = facilityOf(building);
		await page.goto(pathOf(building));
		await expect(heading(page)).toHaveText(building.name as string);
		await expect(page.getByRole('img', { name: 'Outline of the building' })).toBeVisible();

		for (const [label, claims] of [
			['Name', facility.name],
			['Operator', facility.operator],
			['Address', facility.address],
			['City', facility.city],
			['Status', facility.status.map(statusText)]
		] as const) {
			const row = page.locator('dl > div').filter({
				has: page.getByText(label, { exact: true })
			});
			await expect(row.locator('.value').first()).toHaveText(claims[0]?.value as string);
			const links = await row
				.getByRole('link', { name: `${label}, source` })
				.evaluateAll((all) => all.map((link) => link.getAttribute('href')));
			// Claims that read the same share a line, each with its source.
			expect(new Set(links)).toEqual(new Set(claims.map(({ source }) => source)));
		}

		const link = (name: string | RegExp) => page.getByRole('main').getByRole('link', { name });
		const ref = facility.refs.find((known) => known.startsWith('osm:'))?.slice(4) as string;
		await expect(link(/^OpenStreetMap\s*, external/).first()).toHaveAttribute(
			'href',
			`https://www.openstreetmap.org/${ref}`
		);
		await expect(link(/^Edit OpenStreetMap/)).toHaveAttribute(
			'href',
			`https://www.openstreetmap.org/edit?${ref.replace('/', '=')}`
		);
		const form = new URL((await link(/^Report a correction/).getAttribute('href')) as string);
		expect(form.pathname).toMatch(/\/issues\/new$/);
		expect(Object.fromEntries(form.searchParams)).toEqual({
			template: 'correction.yml',
			title: `Correction: ${building.name}`,
			site: await page.locator('link[rel="canonical"]').getAttribute('href')
		});
	});

	test('incomplete, vague, removed and merged sites say what they are', async ({ page }) => {
		const bare = sites.find(({ name, operator }) => name === null && operator === null);
		const region = sites.find(
			(site) => site.precision === 'city' && facilityOf(site).kind === 'region'
		);
		const unplaced = sites.find((site) => {
			if (site.precision !== 'city') return false;
			const { kind, address, refs } = facilityOf(site);
			return kind === 'site' && address.length > 0 && !refs.some((ref) => ref.startsWith('osm:'));
		});
		const removed = retired.find(([, into]) => into === null);
		const merged = retired.find(([, into]) => into !== null);
		if (!bare || !region || !unplaced || !removed || !merged)
			throw new Error('No site of each kind');
		const main = page.getByRole('main');
		const toMap = main.getByRole('link', { name: 'Open on the map' });

		await page.goto(pathOf(bare));
		await expect(heading(page)).toHaveText(/^Unnamed data center (at|in) /);
		await expect(main).toContainText('The sources give neither its name nor its operator.');
		await expect(robots(page)).toHaveAttribute('content', 'noindex');
		await expect(toMap).toBeVisible();

		await page.goto(pathOf(region));
		await expect(main).toContainText('A cloud region is not one data center.');
		await expect(main).toContainText('Its buildings are not on record here.');
		await expect(main.getByRole('heading', { name: 'Building outline' })).toHaveCount(0);
		await expect(robots(page)).toHaveCount(0);

		await page.goto(pathOf(unplaced));
		await expect(main).toContainText(
			'The address is published, but its position is not on record.'
		);
		await page.getByRole('contentinfo').getByRole('link', { name: 'How it works' }).click();
		await expect(heading(page)).toHaveText('About DCLASSIFIED');

		await page.goto(`/dc/${slugOf(removed[0])}`);
		await expect(main).toContainText('No longer listed.');
		await expect(main.locator('time').first()).toHaveText(removed[2]);
		await expect(main.getByRole('heading', { name: 'Last known record' })).toBeVisible();
		await expect(robots(page)).toHaveAttribute('content', 'noindex');
		await expect(toMap).toHaveCount(0);

		await page.goto(`/dc/${slugOf(merged[0])}`);
		await expect(main).toContainText('Merged with another record.');
		await expect(robots(page)).toHaveAttribute('content', 'noindex');
		await main.getByRole('link').click();
		await expect(page).toHaveURL(new RegExp(`/dc/${slugOf(merged[1] as number)}$`));
		await expect(toMap).toHaveAttribute('href', new RegExp(`#lock=${merged[1]}$`));
	});

	test('the about page has the numbers of the dataset, version and links', async ({
		page,
		request
	}) => {
		await page.goto('/about');
		await expect(heading(page)).toHaveText('About DCLASSIFIED');
		const main = page.getByRole('main');
		await expect(main).toContainText(
			`${count(meta.total)} data centers and cloud regions in ${count(meta.countries)} countries, with ${count(meta.operators)} operators`
		);
		await expect(main.locator('.key .number')).toHaveText(
			[
				...PRECISIONS.map((precision) => meta.precision[precision]),
				...STATUSES.map((status) => meta.status[status])
			].map((value) => `${count(value)} sites`)
		);
		const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
		const entry = (term: string) =>
			main.locator('dl > div').filter({ has: page.getByText(term, { exact: true }) });
		await expect(entry('Version').locator('dd')).toHaveText([version, 'Changelog']);
		await expect(entry('Version').getByRole('link')).toHaveAttribute('href', /\/CHANGELOG\.md$/);
		await expect(entry('Data').locator('time')).toHaveText(meta.generated);
		const download = entry('Data').getByRole('link', { name: 'site index as JSON' });
		const file = new URL((await download.getAttribute('href')) as string, page.url()).href;
		expect((await (await request.get(file)).json()).sites).toHaveLength(sites.length);
		await expect(main.getByRole('link', { name: 'correction form' })).toHaveAttribute(
			'href',
			/\/issues\/new\?template=correction\.yml$/
		);
	});
});

test('the page of a site leads to the map and the list, and loads no script', async ({ page }) => {
	const scripts: string[] = [];
	page.on('request', (request) => {
		if (request.resourceType() === 'script') scripts.push(request.url());
	});
	await page.goto(pathOf(building), { waitUntil: 'networkidle' });
	expect(scripts).toEqual([]);

	await page.getByRole('link', { name: 'Open on the map' }).click();
	await live(page);
	await expect(recordOf(page, building)).toBeVisible();
	expect(lockId(page)).toBe(String(building.id));

	await page.goBack();
	await expect(heading(page)).toHaveText(building.name as string);
	await page
		.getByRole('link', {
			name: `${count(ofOperator)} ${ofOperator === 1 ? 'site' : 'sites'} of ${building.operator}`
		})
		.click();
	await expect(page).toHaveURL(/\/list#/);
	expect(linkOf(page).get('operator')).toBe(building.operator);
	await expect(filterResult(page)).toHaveText(`${count(ofOperator)} of ${total} sites`);
});

test('the countries index links every country and shows coverage', async ({ page }) => {
	const scripts: string[] = [];
	page.on('request', (request) => {
		if (request.resourceType() === 'script') scripts.push(request.url());
	});
	await page.goto('/countries', { waitUntil: 'networkidle' });
	expect(scripts).toEqual([]);
	await expect(heading(page)).toHaveText('Countries');
	const rows = page.locator('.countries > li');
	await expect(rows).toHaveCount(meta.countries);
	await expect(rows.first().getByRole('link')).toHaveAttribute(
		'href',
		/(?:^|\/)country\/[a-z]{2}$/
	);
	const coverage = (await rows.first().innerText()).replace(/\s+/g, ' ');
	expect(coverage).toMatch(/Capacity \d+% · PUE \d+% · Year built \d+%/);
});

test('the statistics page summarises the dataset without script', async ({ page }) => {
	const scripts: string[] = [];
	page.on('request', (request) => {
		if (request.resourceType() === 'script') scripts.push(request.url());
	});
	await page.goto('/stats', { waitUntil: 'networkidle' });
	expect(scripts).toEqual([]);
	await expect(heading(page)).toHaveText('Dataset statistics');
	await expect(
		page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Stats' })
	).toHaveAttribute('aria-current', 'page');
	const main = page.getByRole('main');
	const totalMw = sites.reduce((sum, { capacityMw }) => sum + (capacityMw ?? 0), 0);
	const expectedMw = new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(totalMw);
	await expect(main).toContainText(
		`${count(meta.total)} active sites in ${count(meta.countries)} countries`
	);
	await expect(main.locator('.figures')).toContainText(`${expectedMw} MW`);
	await expect(main.getByRole('heading', { name: 'What is on record', exact: true })).toBeVisible();
	await expect(
		main.getByRole('heading', { name: 'Published capacity', exact: true })
	).toBeVisible();
	await expect(
		main.getByRole('heading', { name: 'Published opening year', exact: true })
	).toBeVisible();
	await expect(main.getByRole('heading', { name: 'PUE on record', exact: true })).toBeVisible();
	await expect(main.getByRole('link', { name: 'All fields and sources' })).toHaveAttribute(
		'href',
		/\/quality$/
	);
	await expect(main.locator('a[href*="country/"]').first()).toBeVisible();
	await expect(main.locator('a[href*="dc/"]').first()).toBeVisible();
});

test('key facts show their own source and access date', async ({ page }) => {
	const target = sites.find(({ capacityMw }) => capacityMw != null);
	if (!target) throw new Error('No site with a published capacity');
	const facility = facilityOf(target);
	const claim = facility.capacityMw[0];
	if (!claim) throw new Error('No capacity claim');
	await page.goto(pathOf(target));
	const row = page.locator('dl > div').filter({
		has: page.getByText('Capacity', { exact: true })
	});
	await expect(row.getByRole('link', { name: /Capacity, source/ })).toHaveAttribute(
		'href',
		claim.source
	);
	const date = row.locator('time.accessed');
	await expect(date).toHaveText(`accessed ${claim.accessed}`);
	await expect(date).toHaveAttribute('datetime', claim.accessed);
});

test('photos open in a no-script lightbox and print keeps every section', async ({ page }) => {
	const withPhotos = sites.find((site) => {
		const facility = facilityOf(site);
		return facility.removed === null && (facility.photos?.length ?? 0) > 0;
	});
	if (!withPhotos) throw new Error('No site with a photo');
	const facility = facilityOf(withPhotos);
	const total = facility.photos?.length ?? 0;
	await page.goto(pathOf(withPhotos));
	const enlarge = page.getByRole('link', { name: `Enlarge photograph 1 of ${total}` });
	await expect(enlarge).toBeVisible();
	await enlarge.click();
	await expect(page).toHaveURL(/#photo-1$/);
	const dialog = page.getByRole('dialog', { name: `Photograph 1 of ${total}` });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('link')).toHaveCount(2);
	await expect(dialog.getByText('Photo from')).toBeVisible();
	await page.getByRole('link', { name: 'Close photograph' }).click();
	await expect(dialog).toBeHidden();

	await page.emulateMedia({ media: 'print' });
	await expect(page.getByRole('main').getByRole('heading', { name: 'Sources' })).toBeVisible();
	await expect(
		page.getByRole('main').getByRole('heading', { name: 'Public record' })
	).toBeVisible();
	await expect(page.getByRole('link', { name: 'Open on the map' })).toBeHidden();
	await expect(page.locator('.lightbox').first()).toBeHidden();
});

test('a city page lists sites and links a filtered map and list', async ({ page }) => {
	await page.goto('/country/us');
	const cityLink = page
		.getByRole('main')
		.locator('section')
		.filter({ has: page.getByRole('heading', { name: 'Cities' }) })
		.getByRole('link')
		.first();
	const href = new URL((await cityLink.getAttribute('href')) ?? '', page.url());
	expect(href.pathname).toMatch(/^\/city\/us\/[a-z0-9-]+$/);
	await page.goto(href.href);
	await expect(heading(page)).toHaveText(/^Data centers in /);
	const main = page.getByRole('main');
	await expect(main.getByRole('heading', { name: 'Coverage' })).toBeVisible();
	await expect(main.getByRole('heading', { name: 'Sites' })).toBeVisible();
	const firstSite = main.locator('.sites').getByRole('link').first();
	await expect(firstSite).toBeVisible();
	const firstSiteHref = new URL((await firstSite.getAttribute('href')) ?? '', page.url());
	expect(firstSiteHref.pathname).toMatch(/^\/dc\/[a-z0-9-]+$/);
	const map = new URL(
		(await main.getByRole('link', { name: 'Open on the map' }).getAttribute('href')) ?? '',
		page.url()
	);
	const list = new URL(
		(await main.getByRole('link', { name: 'Open as list' }).getAttribute('href')) ?? '',
		page.url()
	);
	expect(new URLSearchParams(map.hash.slice(1)).get('city')).toBeTruthy();
	expect(new URLSearchParams(list.hash.slice(1)).get('city')).toBeTruthy();
	await expect(main.getByRole('link', { name: /^Country page for/ })).toBeVisible();
});

test('new, dataset and the Atom feed are reachable without script', async ({ page }) => {
	await page.goto('/new');
	await expect(heading(page)).toHaveText('New in the dataset');
	await expect(page.getByRole('contentinfo').getByRole('link', { name: 'New' })).toBeVisible();
	await page.goto('/dataset');
	await expect(heading(page)).toHaveText('Dataset files');
	const main = page.getByRole('main');
	await expect(main.getByRole('link', { name: '/data/index.json' })).toBeVisible();
	await expect(main.getByRole('link', { name: '/data/profile.json' })).toBeVisible();
	const feed = await page.request.get('/changes.xml');
	expect(feed.status()).toBe(200);
	expect(feed.headers()['content-type']).toMatch(/^(application\/atom\+xml|text\/xml)/);
	const text = await feed.text();
	expect(text).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
	expect(text).toContain('DCLASSIFIED dataset changes');
	const alternate = page.locator('link[rel="alternate"][type="application/atom+xml"]');
	await expect(alternate).toHaveAttribute('href', /\/changes\.xml$/);
});

test('the country page has its overview, links and no script', async ({ page }) => {
	const scripts: string[] = [];
	page.on('request', (request) => {
		if (request.resourceType() === 'script') scripts.push(request.url());
	});
	const us = sites.filter(({ country }) => country === 'US');
	const operators = new Set(us.map(({ operator }) => operator).filter(Boolean));
	await page.goto('/country/us', { waitUntil: 'networkidle' });
	expect(scripts).toEqual([]);
	await expect(heading(page)).toHaveText('Data centers in the United States');
	const main = page.getByRole('main');
	await expect(main).toContainText(
		`${count(us.length)} sites in the United States, with ${count(operators.size)} operators on record.`
	);
	await expect(main.getByRole('heading', { name: 'Precision' })).toBeVisible();
	await expect(main.getByRole('heading', { name: 'Coverage' })).toBeVisible();
	await expect(main.getByText('Published capacity')).toBeVisible();
	await expect(main.getByText('PUE', { exact: true })).toBeVisible();
	await expect(main.getByText('Year built', { exact: true })).toBeVisible();
	const targetOf = async (link: Locator) =>
		new URL((await link.getAttribute('href')) ?? '', page.url());
	const mapTarget = await targetOf(main.getByRole('link', { name: 'Open on the map' }));
	expect(mapTarget.pathname).toBe('/');
	expect(mapTarget.hash).toBe('#country=US');
	const listTarget = await targetOf(main.getByRole('link', { name: 'Open as list' }));
	expect(listTarget.pathname).toBe('/list');
	expect(listTarget.hash).toBe('#country=US');
	const operator = main.locator('.named').first().getByRole('link').first();
	await expect(operator).toBeVisible();
	const operatorTarget = await targetOf(operator);
	expect(operatorTarget.pathname).toBe('/list');
	expect(operatorTarget.hash).toContain('operator=');
	expect(operatorTarget.hash).toContain('country=US');
	await expect(main.getByRole('heading', { name: /^Cities$/ })).toBeVisible();
});

test('the map leads to the page of a site and to the about page, and back', async ({ page }) => {
	const [lon, lat] = building.position;
	await page.goto(`/#map=16/${lat}/${lon}/30/55&lock=${building.id}`);
	await live(page);
	const record = recordOf(page, building);
	await expandRecord(record);
	const toPage = record.getByRole('link', { name: 'Page of this site' });
	await expect(toPage).toBeVisible();
	const view = Object.fromEntries(linkOf(page));
	await toPage.click();
	await expect(page).toHaveURL(new RegExp(`${pathOf(building)}$`));
	await expect(heading(page)).toHaveText(building.name as string);

	await page.goBack();
	await live(page);
	await expect(record).toBeVisible();
	expect(Object.fromEntries(linkOf(page))).toEqual(view);

	await page.getByRole('contentinfo').getByRole('link', { name: 'About' }).click();
	await expect(heading(page)).toHaveText('About DCLASSIFIED');
});

test.describe('an address without a page', () => {
	test.use({ expectedErrors: /^Failed to load resource.*404/ });

	test('says so, whatever status the server gives it', async ({ page }) => {
		await page.goto('/dc/no-such-site-0');
		await expect(heading(page)).toHaveText('No page at this address');

		// As Cloudflare Pages does.
		await page.route('**/dc/no-such-site-1', (route) =>
			route.fulfill({ status: 404, contentType: 'text/html', path: 'build/404.html' })
		);
		const response = await page.goto('/dc/no-such-site-1');
		expect(response?.status()).toBe(404);
		await expect(heading(page)).toHaveText('No page at this address');
		await page.getByRole('link', { name: 'Open the map' }).click();
		await live(page);
	});
});
