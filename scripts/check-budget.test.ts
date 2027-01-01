import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { isOver, measure } from './check-budget.ts';

let dir: string;

function put(path: string, content: string) {
	mkdirSync(dirname(join(dir, path)), { recursive: true });
	writeFileSync(join(dir, path), content);
}

/** Hex of random bytes, which gzip cannot shrink below about `bytes`. */
const noise = (bytes: number) => `/*${randomBytes(bytes).toString('hex')}*/`;
const overBudget = () =>
	measure(dir)
		.filter(isOver)
		.map((row) => row.name);

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'budget-'));
	put(
		'index.html',
		'<link href="./_app/entry/a.js" rel="modulepreload"><link href="./_app/a.css" rel="stylesheet">'
	);
	put('_app/a.css', 'body{}');
	put('_app/entry/a.js', 'import{x}from"../chunks/b.js";import("../chunks/map.js");');
	put('_app/chunks/b.js', 'export const x=1;import"./c.js";');
	put('_app/chunks/c.js', '');
	put('_app/chunks/map.js', noise(100_000));
	put('data/index.json', '{}');
	put('dc/a-1.html', '');
});

afterEach(() => rmSync(dir, { recursive: true }));

test('leaves dynamic imports out of the JS budget', () => {
	expect(overBudget()).toEqual([]);
});

test('counts static imports of static imports', () => {
	put('_app/chunks/c.js', noise(71_000));
	expect(overBudget()).toEqual(['JS before the map, gzip']);
});

test('reports a site index and a single file that are too big', () => {
	put('data/index.json', noise(801_000));
	put('map/huge.bin', '');
	truncateSync(join(dir, 'map/huge.bin'), 20 * 1024 ** 2 + 1);
	expect(overBudget()).toEqual(['Largest file (map/huge.bin)', 'Site index, gzip']);
});

test('refuses to pass when index.html loads no script', () => {
	put('index.html', '<p>moved</p>');
	expect(() => measure(dir)).toThrow('loads no script');
});

test('reports a second file for a site', () => {
	put('dc/a-1/__data.json', '{}');
	expect(overBudget()).toEqual(['Other files under dc/']);
});

test('refuses to pass without a page for any site', () => {
	rmSync(join(dir, 'dc'), { recursive: true });
	expect(() => measure(dir)).toThrow('no page under dc/');
});

test('counts city pages and social cards as uploads outside the Pages file limit', () => {
	put('city/us/ashburn.html', '');
	put('og/site-1.webp', 'RIFF');
	expect(overBudget()).toEqual([]);
	const rows = measure(dir);
	expect(rows.find((row) => row.name === 'City pages')?.value).toBe(1);
	expect(rows.find((row) => row.name === 'Social cards')?.value).toBe(1);
	const count = () => measure(dir).find((row) => row.name === 'File count')?.value;
	const before = count();
	put('logos/operators/a.webp', 'RIFF');
	put('photos/operators/a/1.jpg', '');
	expect(count()).toBe(before);
	put('city/us/extra.txt', 'x');
	expect(overBudget()).toEqual(['Other files under city/ and og/']);
});
