// Crawls datacenters.com's provider list and copies each provider's logo, resized to PNG, into
// pipeline/.cache/directories/logos/datacenters/, writes data/logos.json and uploads them to R2
// under logos/datacenters/. Run by hand, with R2 credentials:
// node scripts/directories/logos.mjs
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const CACHE = 'pipeline/.cache/directories/logos/datacenters';
const UA =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
mkdirSync(CACHE, { recursive: true });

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

const resized = await context.newPage();
await resized.setContent('<body></body>');
const resize = (bytes, type) =>
	resized.evaluate(
		async ([data, mime]) => {
			const blob = new Blob([new Uint8Array(data)], { type: mime });
			const bitmap = await createImageBitmap(blob);
			const scale = Math.min(1, 160 / Math.max(bitmap.width, bitmap.height));
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(bitmap.width * scale);
			canvas.height = Math.round(bitmap.height * scale);
			canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			const png = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
			const buffer = new Uint8Array(await png.arrayBuffer());
			let binary = '';
			for (const byte of buffer) binary += String.fromCharCode(byte);
			return btoa(binary);
		},
		[bytes, type]
	);

const entries = [];
let skipped = 0;
const queue = [...providers.values()];
const worker = async () => {
	for (;;) {
		const provider = queue.shift();
		if (!provider) return;
		if (/\/datacenters-logo(\?|$)/.test(provider.logo)) {
			skipped++;
			continue;
		}
		const path = `/logos/datacenters/${provider.slug}.png`;
		const file = join(CACHE, `${provider.slug}.png`);
		if (!existsSync(file)) {
			try {
				const response = await fetch(provider.logo, {
					headers: { 'user-agent': UA },
					signal: AbortSignal.timeout(30000)
				});
				const type = (response.headers.get('content-type') ?? '').split(';')[0];
				if (!response.ok || type === 'image/svg+xml' || !type.startsWith('image/')) {
					skipped++;
					continue;
				}
				const bytes = Buffer.from(await response.arrayBuffer());
				const base64 = await resize(bytes, type);
				writeFileSync(file, Buffer.from(base64, 'base64'));
			} catch (error) {
				skipped++;
				console.error('logo failed', provider.slug, String(error.message).slice(0, 80));
				continue;
			}
		}
		entries.push({
			key: provider.slug,
			name: provider.name,
			page: `https://www.datacenters.com/providers/${provider.slug}`,
			logo: provider.logo,
			path
		});
	}
};
await Promise.all(Array.from({ length: 8 }, worker));
entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
const accessed = new Date().toISOString().slice(0, 10);
writeFileSync(
	'data/logos.json',
	`${JSON.stringify({ source: 'https://www.datacenters.com/providers', accessed, entries })}\n`
);
console.log('logos', entries.length, 'skipped', skipped);
await browser.close();

const upload = spawnSync(process.execPath, ['scripts/upload-dc-pages.ts', CACHE], {
	stdio: 'inherit',
	env: { ...process.env, R2_PREFIX: 'logos' }
});
process.exit(upload.status ?? 1);
