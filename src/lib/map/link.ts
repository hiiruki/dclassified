import { hashParams, replaceHash } from '#lib/state/hash.ts';
import { MAX_PITCH, type View } from './camera.ts';

export { linkedFlat, writeFlat } from '#lib/state/hash.ts';

/** The camera in the address: `#map=zoom/latitude/longitude/bearing/pitch`. */
const PARAM = 'map';
/** Browsers refuse more than about 100 changes of the address in 30 seconds. */
const PAUSE = 300;
/** The limits of MapLibre: a small screen shows the whole globe below zoom 0. */
const MIN_ZOOM = -2;
const MAX_ZOOM = 22;

const round = (value: number, digits: number) => Number(value.toFixed(digits));

export function formatCamera({ center, zoom, bearing, pitch }: View): string {
	// Enough digits to be within half a pixel.
	const digits = Math.max(0, Math.ceil(Math.log10((512 * 2 ** zoom) / 360 / 0.5)));
	const parts = [round(zoom, 2), round(center.lat, digits), round(center.lng, digits)];
	const turned = round(bearing, 1);
	const tilted = Math.round(pitch);
	if (turned || tilted) parts.push(turned);
	if (tilted) parts.push(tilted);
	return parts.join('/');
}

/** Null for anything that is not a camera this map can show. */
export function parseCamera(text: string): View | null {
	const parts = text.split('/');
	const [zoom = 0, lat = 0, lng = 0, bearing = 0, pitch = 0] = parts.map(Number);
	const valid =
		parts.length >= 3 &&
		[lat, lng].every(Number.isFinite) &&
		Math.abs(lat) <= 90 &&
		zoom >= MIN_ZOOM &&
		zoom <= MAX_ZOOM &&
		Math.abs(bearing) <= 180 &&
		pitch >= 0 &&
		pitch <= MAX_PITCH;
	return valid ? { center: { lng, lat }, zoom, bearing, pitch } : null;
}

export const linkedCamera = (hash?: string): View | null =>
	parseCamera(hashParams(hash).get(PARAM) ?? '');

export function createCameraLink() {
	let next: string | null = null;
	let pause: ReturnType<typeof setTimeout> | undefined;

	function flush() {
		pause = undefined;
		if (next === null) return;
		const params = hashParams();
		params.set(PARAM, next);
		next = null;
		replaceHash(params);
		pause = setTimeout(flush, PAUSE);
	}

	return {
		/** @param now does not wait for a write before it, for what a reload must find */
		write(view: View, now = false) {
			const text = formatCamera(view);
			if (!parseCamera(text)) return;
			next = text;
			if (now) clearTimeout(pause);
			if (now || !pause) flush();
		},
		remove: () => clearTimeout(pause)
	};
}
