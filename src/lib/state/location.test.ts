import { expect, test } from 'vitest';
import { LOCATION_TIMEOUT, requestMyLocation } from './location.ts';

const position = {
	coords: { latitude: 52.52, longitude: 13.405 },
	timestamp: 0
} as GeolocationPosition;

test('requests one precise position with a short timeout', async () => {
	const options: PositionOptions[] = [];
	const result = await requestMyLocation({
		getCurrentPosition(success, _error, next) {
			options.push(next as PositionOptions);
			success(position);
		}
	});
	expect(result).toEqual({ ok: true, lat: 52.52, lon: 13.405 });
	expect(options).toEqual([{ enableHighAccuracy: true, timeout: LOCATION_TIMEOUT, maximumAge: 0 }]);
});

test('maps denied, timeout and unavailable errors without throwing', async () => {
	const fail = (code: number) =>
		requestMyLocation({
			getCurrentPosition(_success, error) {
				error?.({ code } as GeolocationPositionError);
			}
		});
	expect(await fail(1)).toEqual({ ok: false, reason: 'denied' });
	expect(await fail(3)).toEqual({ ok: false, reason: 'timeout' });
	expect(await fail(2)).toEqual({ ok: false, reason: 'unavailable' });
});

test('reports missing or blocked geolocation as unsupported or unavailable', async () => {
	expect(await requestMyLocation(undefined)).toEqual({ ok: false, reason: 'unsupported' });
	expect(
		await requestMyLocation({
			getCurrentPosition() {
				throw new Error('blocked');
			}
		})
	).toEqual({ ok: false, reason: 'unavailable' });
});
