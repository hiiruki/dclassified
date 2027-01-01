import { describe, expect, it } from 'vitest';
import type { Precision } from '#lib/data/schema.ts';
import type { Site } from '#lib/data/sites.ts';
import {
	autoPitch,
	createEye,
	createPlanEye,
	directions,
	planPose,
	pose,
	type View,
	worldZoom
} from './camera.ts';
import { frameView } from './frame.ts';

const sites = (precision: Precision, ...positions: [number, number][]): Site[] =>
	positions.map((position, id) => ({
		id,
		name: null,
		operator: null,
		city: null,
		country: 'ZZ',
		status: 'operating',
		precision,
		position
	}));
const none = { top: 0, right: 0, bottom: 0, left: 0 };
const desktop = { width: 1440, height: 900, covered: none };
const phone = { width: 390, height: 844, covered: none };
const withPanel = { ...desktop, covered: { ...none, left: 320, right: 368 } };
type Screen = typeof desktop;

/** Where the sites end up on the screen, in pixels from its top left corner. */
function drawn(list: Site[], view: View, { width, height, covered }: Screen) {
	const shift = {
		x: (covered.left - covered.right) / 2,
		y: (covered.top - covered.bottom) / 2
	};
	const posed = pose(view, shift, height);
	const see = createEye({ ...posed, height }, posed.pitch);
	return list.map(({ position }) => {
		const [x = 0, y = 0, z = 0] = directions([position]);
		const at = see(x, y, z);
		return at && { x: at.x + width / 2, y: at.y + height / 2 };
	});
}
const view = (list: Site[], screen: Screen) => frameView(list, screen) as View;

describe('frameView', () => {
	const spread = {
		'the United States': sites('address', [-149.9, 61.2], [-157.8, 21.3], [-80.2, 25.8], [-68, 45]),
		'across the antimeridian': sites('address', [174.8, -36.9], [178.4, -18.1], [-171.8, -13.8]),
		'one metropolis': sites('building', [139.6, 35.45], [139.8, 35.7], [139.77, 35.62])
	};

	for (const [name, list] of Object.entries(spread)) {
		it.each([
			['desktop', desktop],
			['phone', phone],
			['open panel', withPanel]
		])(`shows all of ${name} in the free part: %s`, (_, screen) => {
			const { covered, width, height } = screen;
			for (const at of drawn(list, view(list, screen), screen)) {
				expect(at?.x).toBeGreaterThan(covered.left);
				expect(at?.x).toBeLessThan(width - covered.right);
				expect(at?.y).toBeGreaterThan(covered.top);
				expect(at?.y).toBeLessThan(height - covered.bottom);
			}
			// And no farther away than it takes.
			const closer = { ...view(list, screen), zoom: view(list, screen).zoom + 1 };
			const outside = drawn(list, { ...closer, pitch: autoPitch(closer.zoom) }, screen).some(
				(at) =>
					!at ||
					at.x < covered.left ||
					at.x > width - covered.right ||
					at.y < covered.top ||
					at.y > height - covered.bottom
			);
			expect(outside).toBe(true);
		});
	}

	for (const [name, list] of Object.entries(spread)) {
		it.each([
			['desktop', desktop],
			['phone', phone],
			['open panel', withPanel]
		])(`shows all of ${name} on the flat map: %s`, (_, screen) => {
			const { covered, width, height } = screen;
			const framed = frameView(list, screen, true) as View;
			const shift = {
				x: (covered.left - covered.right) / 2,
				y: (covered.top - covered.bottom) / 2
			};
			const inside = (view: View) => {
				const see = createPlanEye(planPose(view, shift));
				return list.every(({ position }) => {
					const [x = 0, y = 0, z = 0] = directions([position]);
					const at = see(x, y, z);
					return (
						at.x > covered.left - width / 2 &&
						at.x < width / 2 - covered.right &&
						at.y > covered.top - height / 2 &&
						at.y < height / 2 - covered.bottom
					);
				});
			};
			expect(Math.abs(framed.center.lng)).toBeLessThanOrEqual(180);
			expect(inside(framed)).toBe(true);
			expect(inside({ ...framed, zoom: framed.zoom + 1 })).toBe(false);
		});
	}

	it('goes no farther out on the flat map than it is high', () => {
		const list = sites('city', [103.8, 1.3], [-46.6, -23.5], [8.7, 50.1], [-122.3, 47.6]);
		expect(frameView(list, phone, true)?.zoom).toBeCloseTo(Math.log2(phone.height / 512));
	});

	it('keeps the Pacific in the middle for sites around it', () => {
		const { center } = view(spread['across the antimeridian'], desktop);
		expect(Math.abs(center.lng)).toBeGreaterThan(170);
	});

	it.each([
		['building', 16],
		['city', 10],
		['country', 5]
	] as const)('is no closer to one %s point than its location is known', (precision, zoom) => {
		const list = [...sites(precision, [103.8, 1.3]), ...sites('building', [103.8, 1.3])];
		const framed = view(list, desktop);
		expect(framed.zoom).toBe(zoom);
		expect(framed.center.lng).toBeCloseTo(103.8, 3);
		expect(framed.center.lat).toBeCloseTo(1.3, 3);
	});

	it('shows the side of the globe with the most sites when they are all over it', () => {
		const list = sites(
			'city',
			[103.8, 1.3],
			[106.8, -6.2],
			[101.7, 3.1],
			[-46.6, -23.5],
			[8.7, 50.1]
		);
		const { center, zoom } = view(list, desktop);
		expect(zoom).toBeCloseTo(worldZoom(1440, 900, center.lat));
		const seen = drawn(list, view(list, desktop), desktop);
		expect(seen.slice(0, 3).every(Boolean)).toBe(true);
	});

	describe('with one site far from the others', () => {
		// A grid over the mainland, and Honolulu.
		const mainland = Array.from({ length: 200 }, (_, i): [number, number] => [
			-120 + (i % 20) * 2.5,
			30 + Math.floor(i / 20) * 1.8
		]);
		const honolulu: [number, number] = [-157.8, 21.3];

		it.each([
			['desktop', desktop],
			['phone', phone],
			['open panel', withPanel]
		])('goes closer to many, without it: %s', (_, screen) => {
			const many = sites('address', ...mainland, honolulu);
			const framed = view(many, screen);
			const alone = view(many.slice(0, -1), screen);
			expect(framed.zoom).toBeCloseTo(alone.zoom, 1);
			expect(framed.center.lng).toBeCloseTo(alone.center.lng, 0);
			expect(framed.center.lat).toBeCloseTo(alone.center.lat, 0);
		});

		it('shows all of a few', () => {
			const few = sites('address', ...mainland.filter((_, i) => i % 4 === 0), honolulu);
			const at = drawn(few, view(few, desktop), desktop).at(-1);
			expect(at?.x).toBeGreaterThan(0);
			expect(at?.y).toBeLessThan(desktop.height);
		});

		it('shows all when more than one in a hundred lie there', () => {
			const many = sites('address', ...mainland, honolulu, [-157.9, 21.4], [-156.5, 20.9]);
			expect(drawn(many, view(many, desktop), desktop).at(-1)?.x).toBeGreaterThan(0);
		});

		it('shows all when leaving it out gains little', () => {
			const many = sites('address', ...mainland, [-68, 47]);
			expect(drawn(many, view(many, desktop), desktop).at(-1)?.x).toBeLessThan(desktop.width);
		});
	});

	it('has nothing to show without sites', () => {
		expect(frameView([], desktop)).toBeNull();
	});
});
