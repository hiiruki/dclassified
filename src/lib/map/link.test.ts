import { describe, expect, it } from 'vitest';
import { formatCamera, linkedFlat, parseCamera } from './link.ts';

describe('camera link', () => {
	it('restores a camera to within half a pixel', () => {
		const view = {
			center: { lng: -77.4676234, lat: 39.0077183 },
			zoom: 15.774,
			bearing: -71.26,
			pitch: 62.3
		};
		const text = formatCamera(view);
		expect(text).toBe('15.77/39.007718/-77.467623/-71.3/62');
		expect(parseCamera(text)).toEqual({
			center: { lng: -77.467623, lat: 39.007718 },
			zoom: 15.77,
			bearing: -71.3,
			pitch: 62
		});
	});

	it('leaves out what is zero, and reads it back', () => {
		const text = formatCamera({ center: { lng: 10, lat: 50 }, zoom: 3, bearing: 0, pitch: 0 });
		expect(text).toBe('3/50/10');
		expect(parseCamera(text)).toMatchObject({ bearing: 0, pitch: 0 });
	});

	it('reads the flat plan flag only when it is set to 1', () => {
		expect(linkedFlat('#flat=1&map=3/50/10')).toBe(true);
		expect(linkedFlat('#flat=0&map=3/50/10')).toBe(false);
		expect(linkedFlat('#flat=true')).toBe(false);
		expect(linkedFlat('')).toBe(false);
	});

	it('restores the whole globe of a small screen', () => {
		const view = { center: { lng: -30, lat: 30 }, zoom: -0.52, bearing: 0, pitch: 0 };
		expect(parseCamera(formatCamera(view))).toEqual(view);
	});

	it.each(['', '5', '5/91/0', '5/x/0', '30/0/0', '5/0/0/0/80', '5/0/0/400', '-3/0/0', 'NaN/50/14'])(
		'refuses %j',
		(text) => {
			expect(parseCamera(text)).toBeNull();
		}
	);
});
