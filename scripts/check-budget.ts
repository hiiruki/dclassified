import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

type Row = { name: string; value: number; limit?: number; unit: 'files' | 'MiB' | 'KB' };

const divisor = { files: 1, MiB: 1024 ** 2, KB: 1000 };

const gzipSize = (path: string) => gzipSync(readFileSync(path)).length;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/**
 * Scripts and styles index.html refers to, plus their static imports. `import()` is not followed,
 * except that SvelteKit always loads the error page, node 1, before it starts.
 */
function initialAssets(dir: string, files: string[]): string[] {
	const html = readFileSync(join(dir, 'index.html'), 'utf8');
	const found = new Set([
		...Array.from(html.matchAll(/["']([^"']+\.(?:js|css))["']/g), (match) =>
			join(dir, match[1] ?? '')
		),
		...files.filter((path) => /[\\/]nodes[\\/]1\.[^\\/]+\.js$/.test(path))
	]);
	// A Set also visits entries added while it is being iterated.
	for (const file of found) {
		if (!file.endsWith('.js')) continue;
		const code = readFileSync(file, 'utf8');
		for (const match of code.matchAll(/\b(?:from|import)\s*["'](\.[^"']+\.js)["']/g)) {
			found.add(join(dirname(file), match[1] ?? ''));
		}
	}
	return [...found];
}

export function measure(dir: string): Row[] {
	const files = readdirSync(dir, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => join(entry.parentPath, entry.name))
		.map((path) => ({ path, size: statSync(path).size }));
	const largest = files.reduce((a, b) => (b.size > a.size ? b : a));

	const assets = initialAssets(
		dir,
		files.map((file) => file.path)
	);
	const scripts = assets.filter((path) => path.endsWith('.js'));
	if (scripts.length === 0) throw new Error('index.html loads no script, the check would be void');
	const styles = assets.filter((path) => path.endsWith('.css'));

	const relativeTo = files.map((file) => relative(dir, file.path));
	const underDc = relativeTo.filter((path) => /^dc[\\/]/.test(path));
	const underCity = relativeTo.filter((path) => /^city[\\/].+\.html$/.test(path));
	const underOg = relativeTo.filter((path) => /^og[\\/].+\.webp$/.test(path));
	const pages = underDc.filter((path) => /^dc[\\/][^\\/]+\.html$/.test(path));
	if (pages.length === 0) throw new Error('there is no page under dc/, the check would be void');
	// Copies for the local preview. They are not in git, and production reads them from R2.
	const previews = relativeTo.filter((path) => /^(?:logos|photos)[\\/]/.test(path));
	const uploads = pages.length + underCity.length + underOg.length + previews.length;

	return [
		// Site pages, city pages and social cards are uploads to R2, served by the Worker in
		// workers/dc-pages.js, so the Pages deployment holds every file but those.
		// Cloudflare Pages Free allows 20,000 files.
		{ name: 'File count', value: files.length - uploads, limit: 15_000, unit: 'files' },
		{ name: 'Site pages', value: pages.length, unit: 'files' },
		{ name: 'City pages', value: underCity.length, unit: 'files' },
		{ name: 'Social cards', value: underOg.length, unit: 'files' },
		// One HTML file per site. A server `load` would add a `__data.json` to each.
		{
			name: 'Other files under dc/',
			value: underDc.length - pages.length,
			limit: 0,
			unit: 'files'
		},
		// City pages are one HTML file each and social cards one image each.
		{
			name: 'Other files under city/ and og/',
			value: relativeTo.filter(
				(path) =>
					(/^city[\\/]/.test(path) && !/^city[\\/].+\.html$/.test(path)) ||
					(/^og[\\/]/.test(path) && !/^og[\\/].+\.webp$/.test(path))
			).length,
			limit: 0,
			unit: 'files'
		},
		{
			name: `Largest file (${relative(dir, largest.path)})`,
			value: largest.size,
			limit: 20 * divisor.MiB,
			unit: 'MiB'
		},
		{
			name: 'JS before the map, gzip',
			value: sum(scripts.map(gzipSize)),
			limit: 70 * divisor.KB,
			unit: 'KB'
		},
		{ name: 'CSS before the map, gzip', value: sum(styles.map(gzipSize)), unit: 'KB' },
		{
			name: 'Site index, gzip',
			value: gzipSize(join(dir, 'data/index.json')),
			limit: 800 * divisor.KB,
			unit: 'KB'
		}
	];
}

export const isOver = (row: Row) => row.limit !== undefined && row.value > row.limit;

function format(value: number | undefined, unit: Row['unit']): string {
	if (value === undefined) return '-';
	return `${(value / divisor[unit]).toFixed(unit === 'files' ? 0 : 1)} ${unit}`;
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
	const rows = measure('build');
	const width = Math.max(...rows.map((row) => row.name.length));
	for (const row of rows) {
		const value = format(row.value, row.unit).padStart(12);
		const limit = format(row.limit, row.unit).padStart(12);
		console.log(`${row.name.padEnd(width)}${value}${limit}  ${isOver(row) ? 'OVER' : 'ok'}`);
	}
	if (rows.some(isOver)) {
		console.error('The build is over budget.');
		process.exitCode = 1;
	}
}
