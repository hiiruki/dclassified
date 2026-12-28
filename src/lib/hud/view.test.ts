import { expect, test } from 'vitest';
import type { MapView } from '#lib/map/types.ts';
import { viewText } from './view.ts';

const view: MapView = {
	...{ lat: 59.4221354, lon: 17.9165792, zoom: 16.42 },
	...{ pitch: 61.7, heading: 359.6, inView: 1234 }
};

test('the readout is as exact as the zoom', () => {
	expect(viewText(view)).toEqual({
		lat: '59.42214',
		lon: '17.91658',
		zoom: '16.4',
		pitch: '62°',
		heading: '0°',
		inView: '1,234'
	});
	expect(viewText({ ...view, zoom: 0 }).lat).toBe('59.4');
	expect(viewText({ ...view, zoom: 10 }).lat).toBe('59.4221');
	expect(viewText({ ...view, zoom: 22 }).lat).toBe('59.42214');
});

test('no minus before zero, no number before the sites arrive', () => {
	const text = viewText({ ...view, zoom: 1, lat: -0.01, lon: -0.2, inView: null });
	expect(text).toMatchObject({ lat: '0.0', lon: '-0.2', inView: '–' });
});
