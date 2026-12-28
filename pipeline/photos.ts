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
