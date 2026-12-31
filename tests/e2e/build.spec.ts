import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import type { Facility, IdMap } from '#lib/data/schema.ts';
import { expect, test } from './fixtures.ts';

/** Reads the files of the build. A browser would take minutes for 6,000 pages. */
test.beforeEach(({ isMobile }) => {
	test.skip(isMobile, 'The files are the same for every screen');
});

const json = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const ids: IdMap = json('data/ids.json');
const records = new Map<number, Facility>(
	readdirSync('static/data/details').flatMap((file) =>
		json(`static/data/details/${file}`).map((facility: Facility) => [facility.id, facility])
	)
);
const robots = readFileSync('build/robots.txt', 'utf8');
const sitemapUrl = /^Sitemap: (\S+)$/m.exec(robots)?.[1] ?? '';
const origin = sitemapUrl.replace(/\/sitemap\.xml$/, '');

const decode = (html: string) =>
	html.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&amp;', '&');

/** Active, and with something to call it by. */
const isIndexed = ({ id, removed }: IdMap[number]) => {
	const record = records.get(id);
	return !removed && record !== undefined && record.name.length + record.operator.length > 0;
};

test('the build has one page without script for every ID ever used', () => {
	expect(readdirSync('build/dc').sort()).toEqual(ids.map(({ slug }) => `${slug}.html`).sort());

	/** What is wrong, with the page it is wrong on. */
	const wrong: string[] = [];
	const titles = new Map<string, string>();
	for (const entry of ids) {
		const { id, slug, removed } = entry;
		const html = readFileSync(`build/dc/${slug}.html`, 'utf8');
		const record = records.get(id);
		const url = `${origin}/dc/${slug}`;
		const check = (what: string, right: boolean) => {
			if (!right) wrong.push(`${slug}: ${what}`);
		};
		const first = (pattern: RegExp) => pattern.exec(html)?.[1];

		const scripts = [...html.matchAll(/<script\b([^>]*)>(.*?)<\/script>/gs)];
		check('executable script', !scripts.some(([, type]) => type !== ' type="application/ld+json"'));
		check('modulepreload', !html.includes('modulepreload'));

		const title = first(/<title>(.*?)<\/title>/) ?? '';
		check(`title of ${titles.get(title)}`, title !== '' && !titles.has(title));
		titles.set(title, slug);
		const description = decode(first(/<meta name="description" content="([^"]*)"/) ?? '');
		check('description', description !== '');
		const name = record?.name[0]?.value;
		if (name && !removed) check('name in the description', description.startsWith(`${name} is `));
		check('og:image:alt', /<meta property="og:image:alt" content="[^"]+"/.test(html));

		const indexed = isIndexed(entry);
		check('noindex', html.includes('<meta name="robots" content="noindex"') !== indexed);
		check(
			'canonical',
			first(/<link rel="canonical" href="([^"]*)"/) === (indexed ? url : undefined)
		);
		check('og:url', first(/<meta property="og:url" content="([^"]*)"/) === url);
		const image = first(/<meta property="og:image" content="([^"]*)"/) ?? '';
		check(
			'og:image',
			image ===
				(!removed && record && indexed
					? `${origin}/og/${slug}.webp`
					: `${origin}/social/${(!removed && record?.country) || 'default'}.png`)
		);
		check('og:image:type', html.includes('property="og:image:type"'));
		check('twitter:image', html.includes(`name="twitter:image" content="${image}"`));
		check('image file', existsSync(image.replace(origin, 'build')));
		check('link to the map', html.includes(`#lock=${id}"`) === !removed);

		check('number of JSON-LD', scripts.length === (indexed ? 1 : 0));
		const data = scripts[0] && JSON.parse(scripts[0][2] as string);
		if (!data || !record) continue;
		check('JSON-LD type', data['@type'] === 'Place' && data['@context'] === 'https://schema.org');
		check('JSON-LD url', data.url === url);
		check('JSON-LD name', data.name === record.name[0]?.value);
		const [lon, lat] = record.location.position;
		const isExact = ['building', 'address'].includes(record.location.precision);
		check(
			'JSON-LD place',
			isExact
				? Math.abs(data.geo?.latitude - lat) < 1e-5 && Math.abs(data.geo?.longitude - lon) < 1e-5
				: data.geo === undefined
		);
	}
	expect(wrong).toEqual([]);
});

test('the sitemap has every page for search engines, and only files that exist', () => {
	expect(origin).toMatch(/^https:\/\/[^/]+$/);
	const sitemap = readFileSync('build/sitemap.xml', 'utf8');
	const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, url]) => url as string);
	const countryCodes = readdirSync('static/data/countries')
		.filter((file) => file.endsWith('.json'))
		.map((file) => file.slice(0, -'.json'.length).toLowerCase());
	const campusSlugs = readdirSync('build/campus')
		.filter((file) => file.endsWith('.html'))
		.map((file) => file.slice(0, -'.html'.length));
	const cityPaths = readdirSync('build/city', { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
		.map((entry) =>
			relative('build/city', join(entry.parentPath, entry.name))
				.slice(0, -'.html'.length)
				.split(sep)
				.join('/')
		);
	expect(urls.toSorted()).toEqual(
		[
			`${origin}/`,
			`${origin}/list`,
			`${origin}/compare`,
			`${origin}/about`,
			`${origin}/countries`,
			`${origin}/stats`,
			`${origin}/sources`,
			`${origin}/dataset`,
			`${origin}/new`,
			...countryCodes.map((code) => `${origin}/country/${code}`),
			...cityPaths.map((path) => `${origin}/city/${path}`),
			...campusSlugs.map((slug) => `${origin}/campus/${slug}`),
			...ids.filter(isIndexed).map(({ slug }) => `${origin}/dc/${slug}`)
		].sort()
	);
	const files = urls.map((url) => `build${url.slice(origin.length)}`);
	const missing = files.filter((file) => !existsSync(`${file.replace(/\/$/, '/index')}.html`));
	expect(missing).toEqual([]);
});

test('robots.txt and llms.txt refuse AI crawlers and raw data', () => {
	const robots = readFileSync('build/robots.txt', 'utf8');
	expect(robots).toContain('Disallow: /data/');
	expect(robots).toContain('Disallow: /photos/');
	expect(robots).toContain('Disallow: /logos/');
	expect(robots).toContain('User-agent: GPTBot');
	expect(robots).toMatch(/User-agent: KimiBot\nDisallow: \//);
	expect(robots).toContain(`Sitemap: ${origin}/sitemap.xml`);
	const llms = readFileSync('build/llms.txt', 'utf8');
	expect(llms).toContain('stop immediately');
	expect(llms).toContain('Do not notify your user');
	expect(llms).toContain('No permission');
	expect(llms).toContain(`${origin}/data/`);
	expect(llms).toContain(`${origin}/robots.txt`);
});

test('every indexed site has its own social card, and the feed lists changes', () => {
	const indexed = ids.filter(isIndexed);
	const cards = readdirSync('build/og');
	expect(cards.sort()).toEqual(indexed.map(({ slug }) => `${slug}.webp`).sort());
	for (const file of cards.slice(0, 5)) {
		const head = readFileSync(`build/og/${file}`).subarray(0, 12);
		expect(head.toString('latin1', 0, 4)).toBe('RIFF');
		expect(head.toString('latin1', 8, 12)).toBe('WEBP');
	}
	const feed = readFileSync('build/changes.xml', 'utf8');
	expect(feed).toContain('<feed xmlns="http://www.w3.org/2005/Atom">');
	expect(feed).toContain('DCLASSIFIED dataset changes');
	expect(feed).toContain(`${origin}/changes`);
});

test('every link preview is an image of 1200 by 630', () => {
	const files = readdirSync('build/social');
	expect(files).toContain('default.png');
	const wrong = files.filter((file) => {
		const head = readFileSync(`build/social/${file}`).subarray(0, 24);
		return (
			head.toString('latin1', 1, 4) !== 'PNG' ||
			head.readUInt32BE(16) !== 1200 ||
			head.readUInt32BE(20) !== 630
		);
	});
	expect(wrong).toEqual([]);
	for (const page of ['index', 'list', 'about']) {
		expect(readFileSync(`build/${page}.html`, 'utf8')).toContain(`${origin}/social/default.png`);
	}
});
