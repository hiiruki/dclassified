/** Seconds a visitor waits for the browser to answer a location request. */
export const LOCATION_TIMEOUT = 15_000;

export type LocationFailure = 'unsupported' | 'denied' | 'unavailable' | 'timeout';

export type LocationResult =
	| { ok: true; lon: number; lat: number }
	| { ok: false; reason: LocationFailure };

type Locator = Pick<Geolocation, 'getCurrentPosition'>;

/**
 * Asks for one position. The browser shows its permission prompt here, never before this is called.
 * No watcher is started, and the position is never stored.
 */
export function requestMyLocation(
	geolocation: Locator | undefined = typeof navigator === 'undefined'
		? undefined
		: navigator.geolocation
): Promise<LocationResult> {
	if (!geolocation) return Promise.resolve({ ok: false, reason: 'unsupported' });
	return new Promise((resolve) => {
		try {
			geolocation.getCurrentPosition(
				({ coords }) => resolve({ ok: true, lon: coords.longitude, lat: coords.latitude }),
				({ code }) =>
					resolve({
						ok: false,
						reason: code === 1 ? 'denied' : code === 3 ? 'timeout' : 'unavailable'
					}),
				{ enableHighAccuracy: true, timeout: LOCATION_TIMEOUT, maximumAge: 0 }
			);
		} catch {
			resolve({ ok: false, reason: 'unavailable' });
		}
	});
}
