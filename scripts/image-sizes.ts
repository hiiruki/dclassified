import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

type Size = [number, number];

const JPEG_SOF = new Set([
	0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);

function jpeg(buffer: Buffer): Size | null {
	let offset = 2;
	while (offset + 9 < buffer.length) {
		if (buffer[offset] !== 0xff) return null;
		const marker = buffer[offset + 1] as number;
		const length = buffer.readUInt16BE(offset + 2);
		if (JPEG_SOF.has(marker)) {
			return [buffer.readUInt16BE(offset + 7), buffer.readUInt16BE(offset + 5)];
		}
		offset += 2 + length;
	}
	return null;
}

function webp(buffer: Buffer): Size | null {
	const chunk = buffer.toString('ascii', 12, 16);
	if (chunk === 'VP8X' && buffer.length >= 30) {
		return [buffer.readUIntLE(24, 3) + 1, buffer.readUIntLE(27, 3) + 1];
	}
	if (chunk === 'VP8L' && buffer.length >= 25 && buffer[20] === 0x2f) {
		const bits = buffer.readUInt32LE(21);
		return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
	}
	if (chunk === 'VP8 ' && buffer.length >= 30) {
		return [buffer.readUInt16LE(26) & 0x3fff, buffer.readUInt16LE(28) & 0x3fff];
	}
	return null;
}

async function size(file: string): Promise<Size | null> {
	const buffer = await readFile(file);
	if (buffer.length >= 24 && buffer.toString('ascii', 1, 4) === 'PNG') {
		return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
	}
	if (buffer.length >= 10 && buffer.toString('ascii', 0, 3) === 'GIF') {
		return [buffer.readUInt16LE(6), buffer.readUInt16LE(8)];
	}
	if (buffer.length >= 4 && buffer[0] === 0xff && buffer[1] === 0xd8) return jpeg(buffer);
	if (buffer.length >= 30 && buffer.toString('ascii', 0, 4) === 'RIFF') return webp(buffer);
	if (buffer.length >= 24 && buffer.toString('ascii', 4, 8) === 'ftyp') {
		const at = buffer.indexOf('ispe', 0, 'ascii');
		if (at >= 0 && at + 16 <= buffer.length) {
			return [buffer.readUInt32BE(at + 4), buffer.readUInt32BE(at + 8)];
		}
	}
	return null;
}

async function files(folder: string): Promise<string[]> {
	const entries = await readdir(folder, { withFileTypes: true });
	const paths: string[] = [];
	for (const entry of entries) {
		if (entry.name.startsWith('.')) continue;
		const path = join(folder, entry.name);
		if (entry.isDirectory()) paths.push(...(await files(path)));
		else paths.push(path);
	}
	return paths;
}

const sizes: Record<string, Size> = {};
for (const file of await files('static/photos')) {
	const found = await size(file);
	if (found) sizes[`/${relative('static', file).split(sep).join('/')}`] = found;
}
// From the logos in git: static/logos is only a preview copy and can lag behind.
const logos: Record<string, { path: string }> = JSON.parse(
	await readFile('static/data/logos.json', 'utf8')
);
for (const path of [...new Set(Object.values(logos).map((logo) => logo.path))].sort()) {
	const found = await size(join('data', path));
	if (found) sizes[path] = found;
}
await writeFile('static/data/image-sizes.json', JSON.stringify(sizes));
console.log(`${Object.keys(sizes).length} image sizes written`);
