// Crawls datacenters.com's provider list, writes data/logos.json with the original logo URLs,
// then runs scripts/directories/logo-masks.mjs to fetch the originals, build the monochrome and
// colour 512 px WebP copies and upload both sets to R2. Run: node scripts/directories/logos.mjs
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';

const browser = await chromium.launch({ channel: 'chromium', headless: true });
const context = await browser.newContext({
	viewport: { width: 1280, height: 900 },
	userAgent: UA
});
const page = await context.newPage();

const providers = new Map();
const collect = async () => {
	const rows = await page.evaluate(() => {
		const out = [];
		for (const link of document.querySelectorAll('a[href^="/providers/"]')) {
			const href = link.getAttribute('href') ?? '';
			if (!/^\/providers\/[a-z0-9-]+$/.test(href)) continue;
			const img = link.querySelector('img');
			if (!img) continue;
			const src = img.getAttribute('src') ?? '';
			const url = src.match(/[?&]url=([^&]+)/);
			out.push({
				slug: href.split('/').pop(),
				name: img.getAttribute('alt') || (link.textContent ?? '').trim(),
				logo: url ? decodeURIComponent(url[1]) : src
			});
		}
		return out;
	});
	for (const row of rows) {
		if (!row.logo.startsWith('https://res.cloudinary.com/')) continue;
		if (!providers.has(row.slug)) providers.set(row.slug, row);
	}
};

await page.goto('https://www.datacenters.com/providers', {
	waitUntil: 'domcontentloaded',
	timeout: 60000
});
await page
	.waitForFunction(() => !/Security Checkpoint|Just a moment/i.test(document.title), null, {
		timeout: 45000
	})
	.catch(() => {});
await page.waitForTimeout(2500);
await collect();
const info = await page
	.locator('[data-testid=page-info]')
	.innerText()
	.catch(() => 'Page 1 of 1');
const total = Number(info.split('of')[1]) || 1;
for (let index = 2; index <= total; index++) {
	const before = await page.locator('[data-testid=page-info]').innerText();
	await page.locator('[data-testid=next-page-button]').click();
	await page
		.waitForFunction(
			(previous) => document.querySelector('[data-testid=page-info]')?.textContent !== previous,
			before,
			{ timeout: 20000 }
		)
		.catch(() => {});
	await page.waitForTimeout(1600);
	await collect();
}
console.log('providers', providers.size);
await browser.close();

const entries = [...providers.values()]
	.filter((provider) => !/\/datacenters-logo(\?|$)/.test(provider.logo))
	.map((provider) => ({
		key: provider.slug,
		name: provider.name,
		page: `https://www.datacenters.com/providers/${provider.slug}`,
		logo: provider.logo,
		path: `/logos/operators/${provider.slug}.webp`
	}))
	.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
const accessed = new Date().toISOString().slice(0, 10);
writeFileSync(
	'data/logos.json',
	`${JSON.stringify({ source: 'https://www.datacenters.com/providers', accessed, entries })}\n`
);
console.log('entries', entries.length);

const result = spawnSync(
	process.execPath,
	['scripts/directories/logo-masks.mjs', ...process.argv.slice(2)],
	{ stdio: 'inherit' }
);
process.exit(result.status ?? 1);
