import { readFile } from 'node:fs/promises';

export type ImageSize = [number, number];

let sizes: Promise<Record<string, ImageSize>> | undefined;

/** Dimensions of the local photos and logos, used only while pages are built. */
export function imageSizes(): Promise<Record<string, ImageSize>> {
	sizes ??= readFile('static/data/image-sizes.json', 'utf8')
		.then((text) => JSON.parse(text) as Record<string, ImageSize>)
		.catch(() => ({}));
	return sizes;
}
