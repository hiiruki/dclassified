import type { MapView } from '#lib/map/types.ts';
import { count } from './count.ts';

/** Decimals of a degree that are at least as fine as a pixel, down to about a meter. */
const decimals = (zoom: number) =>
	Math.min(5, Math.max(1, Math.ceil(Math.log10((512 * 2 ** zoom) / 360))));

/** Rounding leaves "-0.0", which is no place. */
const degrees = (value: number, digits: number) =>
	value.toFixed(digits).replace(/^-(0\.?0*)$/, '$1');

/** The view as the readout shows it. */
export const viewText = (view: MapView): Record<keyof MapView, string> => ({
	lat: degrees(view.lat, decimals(view.zoom)),
	lon: degrees(view.lon, decimals(view.zoom)),
	zoom: view.zoom.toFixed(1),
	pitch: `${Math.round(view.pitch)}°`,
	// 359.6° is north, not 360°.
	heading: `${Math.round(view.heading) % 360}°`,
	inView: view.inView === null ? '–' : count(view.inView)
});
