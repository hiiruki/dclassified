/**
 * Where a directory's photo is served from our own origin. Each directory source has one stable
 * path per listing and file, so `scripts/directories/photos.mjs` can upload to the same path.
 */
export function photoPath(source: string, key: string): string | null {
	let url: URL;
	try {
		url = new URL(source);
	} catch {
		return null;
	}
	if (url.protocol !== 'https:') return null;
	const ext = (url.pathname.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'jpg')
		.toLowerCase()
		.replace(/^jpeg$|^jfif$/, 'jpg');
	if (!/^[a-z0-9]{2,5}$/.test(ext)) return null;
	const safeKey = key
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	if (!safeKey) return null;
	if (url.hostname === 'static.datacentermap.com') return `/photos/datacentermap/${safeKey}.${ext}`;
	if (url.hostname === 'cdn.baxtel.com') {
		const file = url.pathname.split('/').pop() ?? '';
		const base = file
			.replace(/\.[a-z0-9]+$/i, '')
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 80);
		if (!base) return null;
		return `/photos/baxtel/${safeKey}/${base}.${ext}`;
	}
	return null;
}

/** Stable local path for a photograph an operator publishes on its own facility page. */
export function operatorPhotoPath(source: string, website: string, index: number): string | null {
	let image: URL;
	let page: URL;
	try {
		image = new URL(source);
		page = new URL(website);
	} catch {
		return null;
	}
	if (image.protocol !== 'https:' || !/^https?:$/.test(page.protocol)) return null;
	const ext = (image.pathname.match(/\.([a-z0-9]+)$/i)?.[1] ?? 'jpg')
		.toLowerCase()
		.replace(/^jpeg$|^jfif$/, 'jpg');
	if (!/^[a-z0-9]{2,5}$/.test(ext)) return null;
	const slug = `${page.hostname.replace(/^www\./i, '')}${page.pathname}${page.hash}`
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 100);
	if (!slug) return null;
	return `/photos/operators/${slug}/${index + 1}.${ext}`;
}
