import { describe, expect, it } from 'vitest';
import {
	autoPitch,
	buildingZoom,
	clusterZoom,
	countInView,
	createEye,
	createTilt,
	directions,
	flightDuration,
	holdAnchor,
	isInView,
	orbitStep,
	placeAt,
	placeZoom,
	createPlanEye,
	planPose,
	planWorldZoom,
	pose,
	worldZoom
} from './camera.ts';

describe('autoPitch', () => {
	it('is flat over the globe, 62 over a city, and never dips on the way', () => {
		expect(autoPitch(0)).toBe(0);
		expect(autoPitch(4.5)).toBe(0);
		expect(autoPitch(10)).toBe(62);
		expect(autoPitch(18)).toBe(62);
		for (let zoom = 0; zoom < 18; zoom += 0.1) {
			const step = autoPitch(zoom + 0.1) - autoPitch(zoom);
			expect(step).toBeGreaterThanOrEqual(0);
			expect(step).toBeLessThan(2);
		}
	});
});

describe('createTilt', () => {
	const atRest = (pitch: number) => {
		const tilt = createTilt();
		tilt.settle(pitch);
		return tilt;
	};

	it('follows the zoom while nobody asks for another pitch', () => {
		const tilt = atRest(0);
		expect(tilt.draw(0, 7)).toBe(autoPitch(7));
		expect(tilt.draw(0, 12)).toBe(62);
	});

	it('keeps a manual tilt across zooms, until the world view', () => {
		const tilt = atRest(62);
		expect(tilt.draw(30, 12)).toBe(30);
		tilt.settle(30);
		expect(tilt.draw(30, 8)).toBe(30);
		expect(tilt.draw(30, 4)).toBeLessThan(30);
		expect(tilt.draw(30, 2)).toBe(0);
		expect(tilt.draw(30, 12)).toBe(62);
	});

	it('honors the pitch of the first camera, even a flat one', () => {
		for (const pitch of [0, 40]) {
			const tilt = createTilt();
			// MapLibre may show the default camera before the one from the hash.
			tilt.draw(0, 0);
			expect(tilt.draw(pitch, 12)).toBe(pitch);
			tilt.settle(pitch);
			expect(tilt.draw(pitch, 13)).toBe(pitch);
		}
	});

	it('keeps a pitch it was brought to, unless it is the automatic one', () => {
		const tilt = atRest(62);
		tilt.adopt(50, 16);
		expect(tilt.draw(50, 15)).toBe(50);
		// What made room for a panel must not leave the network view steeper than usual.
		expect(tilt.draw(50, 7)).toBe(autoPitch(7));
		expect(tilt.draw(50, 12)).toBe(62);
		tilt.adopt(61.8, 16);
		expect(tilt.draw(61.8, 15)).toBe(62);
	});

	it('keeps a link flat or steep, whatever pitch the map had', () => {
		for (const pitch of [0, 74]) {
			const tilt = atRest(pitch);
			tilt.adopt(pitch, 12);
			expect(tilt.draw(pitch, 12)).toBe(pitch);
		}
	});

	it('takes a rounded automatic pitch from the hash for what it is', () => {
		const tilt = createTilt();
		tilt.draw(Math.round(autoPitch(7)), 7);
		expect(tilt.isManual()).toBe(false);
	});
});

describe('holdAnchor', () => {
	const view = { center: { lng: 8, lat: 50 }, zoom: 6, bearing: 40, height: 900 };

	it.each([
		[0, 0],
		[500, -350],
		[-600, 400]
	])('keeps the place under %i, %i when the pitch changes', (x, y) => {
		const before = placeAt({ x, y }, view, 5);
		const center = holdAnchor({ x, y }, view, 5, 40);
		const after = placeAt({ x, y }, { ...view, center }, 40);
		expect(after?.lng).toBeCloseTo(before?.lng ?? Number.NaN, 4);
		expect(after?.lat).toBeCloseTo(before?.lat ?? Number.NaN, 4);
	});

	it('leaves the center alone when the point looks past the globe', () => {
		const world = { ...view, zoom: 1 };
		expect(placeAt({ x: 700, y: 0 }, world, 0)).toBeNull();
		expect(holdAnchor({ x: 700, y: 0 }, world, 0, 30)).toEqual(view.center);
	});
});

describe('pose', () => {
	const view = { center: { lng: 139.78, lat: 35.69 }, zoom: 17, bearing: 70, pitch: 62 };
	const height = 844;

	it.each([
		['a side panel', { x: -190, y: 0 }],
		['a small sheet', { x: 0, y: -80 }],
		['an open sheet', { x: 0, y: -210 }]
	])('puts the site beside the center for %s, seen from the same height', (_, shift) => {
		const posed = pose(view, shift, height);
		const site = placeAt(shift, { ...posed, height }, posed.pitch);
		expect(site?.lng).toBeCloseTo(view.center.lng, 6);
		expect(site?.lat).toBeCloseTo(view.center.lat, 6);
		const altitude = (at: typeof view) => Math.cos((at.pitch * Math.PI) / 180) / 2 ** at.zoom;
		expect(altitude(posed) / altitude(view)).toBeCloseTo(1, 6);
	});

	it('changes nothing without panels', () => {
		expect(pose(view, { x: 0, y: 0 }, height)).toEqual(view);
	});

	it('stays level enough on a globe seen from above', () => {
		const posed = pose({ ...view, zoom: 5, pitch: 0 }, { x: 0, y: -210 }, height);
		expect(posed.pitch).toBe(0);
	});
});

describe('planPose', () => {
	const view = { center: { lng: 139.78, lat: 35.69 }, zoom: 17, bearing: 0, pitch: 0 };
	const [x = 0, y = 0, z = 0] = directions([[139.78, 35.69]]);

	it.each([
		['a side panel', { x: -190, y: 0 }],
		['a small sheet', { x: 0, y: -80 }],
		['an open sheet', { x: 0, y: -210 }]
	])('puts the site beside the center for %s without tilting', (_, shift) => {
		for (const zoom of [3, 17]) {
			const posed = planPose({ ...view, zoom }, shift);
			expect(posed).toMatchObject({ zoom, bearing: 0, pitch: 0 });
			const site = createPlanEye(posed)(x, y, z);
			expect(site.x).toBeCloseTo(shift.x, 3);
			expect(site.y).toBeCloseTo(shift.y, 3);
		}
	});
});

describe('the flat map', () => {
	const screen = { width: 1440, height: 900 };
	const world = { center: { lng: -30, lat: 30 }, bearing: 0, pitch: 0 };
	// Seattle, Sydney, Tokyo and Auckland are never on one side of a globe seen from the Atlantic.
	const places = directions([
		[-122.3, 47.6],
		[151.2, -33.9],
		[139.7, 35.7],
		[174.8, -36.9]
	]);

	it('has every place on the screen at once', () => {
		const zoom = planWorldZoom(screen.width, screen.height);
		expect(countInView(places, { ...world, zoom }, screen, true)).toBe(4);
		expect(countInView(places, { ...world, zoom }, screen)).toBeLessThan(4);
	});

	it('goes on past the antimeridian', () => {
		const see = createPlanEye({ center: { lng: 179, lat: 0 }, zoom: 5 });
		const [x = 0, y = 0, z = 0] = directions([[-179, 0]]);
		expect(see(x, y, z).x).toBeCloseTo((2 / 360) * 512 * 2 ** 5, 3);
		expect(see(x, y, z).y).toBeCloseTo(0, 3);
	});
});

describe('worldZoom', () => {
	it('fits the shorter side and stays in the zoom range', () => {
		const desktop = worldZoom(1440, 900, 20);
		const phone = worldZoom(390, 844, 20);
		expect(phone).toBeGreaterThan(0);
		expect(desktop).toBeGreaterThan(phone);
		expect(desktop).toBeLessThan(3);
	});
});

describe('placeZoom', () => {
	it('goes as close as the location is known, and never outward', () => {
		expect(placeZoom('city', 6)).toBe(10);
		expect(placeZoom('country', 3)).toBe(5);
		expect(placeZoom('building', 12)).toBe(16);
		expect(placeZoom('address', 17)).toBeNull();
		for (const zoom of [9.9999, 10, 12]) expect(placeZoom('city', zoom)).toBeNull();
		expect(placeZoom('country', 6)).toBeNull();
	});
});

describe('buildingZoom', () => {
	const pixels = (reach: number, latitude: number, zoom: number) =>
		(2 * reach * 512 * 2 ** zoom) / (40_075_017 * Math.cos((latitude * Math.PI) / 180));

	it.each([
		['desktop', { width: 1440, height: 900 }],
		['phone', { width: 390, height: 844 }]
	])('fits a 400 m hall and a small building on a %s', (_, screen) => {
		const hall = buildingZoom(210, 39, screen);
		expect(pixels(210, 39, hall)).toBeLessThan(Math.min(screen.width, screen.height) * 0.7);
		const small = buildingZoom(18, 35, screen);
		expect(small).toBeGreaterThan(hall);
		expect(pixels(18, 35, small)).toBeGreaterThan(80);
	});

	it.each([
		{ width: -298, height: 700 },
		{ width: 0, height: 0 }
	])('stays a usable zoom while panels cover everything: %o', (screen) => {
		expect(buildingZoom(120, 39, screen)).toBe(14.5);
	});

	it('has an answer without an outline', () => {
		expect(buildingZoom(null, 0, { width: 1440, height: 900 })).toBe(16.5);
	});
});

describe('orbitStep', () => {
	it('turns 8 degrees clockwise in a second of frames', () => {
		let angle = 0;
		for (let frame = 0; frame < 60; frame++) {
			angle += orbitStep((frame * 1000) / 60, ((frame + 1) * 1000) / 60);
		}
		expect(angle).toBeCloseTo(8);
	});

	it('goes on after a hidden tab instead of jumping ahead', () => {
		expect(orbitStep(0, 60_000)).toBeLessThan(1);
		expect(orbitStep(10, 0)).toBe(0);
	});
});

describe('createEye', () => {
	const camera = { center: { lng: 139.7, lat: 35.7 }, zoom: 11, bearing: 70, height: 900 };

	it.each([
		[0, 0],
		[500, -200],
		[-600, 400]
	])('sees a place where `placeAt` found it: %i, %i', (x, y) => {
		for (const [zoom, pitch] of [
			[3.5, 0],
			[11, 62]
		] as const) {
			const at = placeAt({ x: x / 3, y: y / 3 }, { ...camera, zoom }, pitch);
			const [a = 0, b = 0, c = 0] = directions([[at?.lng ?? 0, at?.lat ?? 0]]);
			const seen = createEye({ ...camera, zoom }, pitch)(a, b, c);
			expect(seen?.x).toBeCloseTo(x / 3, 3);
			expect(seen?.y).toBeCloseTo(y / 3, 3);
		}
	});
});

describe('countInView', () => {
	it('counts what is on this side of the globe and on the screen', () => {
		const places = directions([
			[10, 50],
			[10, 50],
			[-100, 40],
			[-170, -50]
		]);
		const screen = { width: 1440, height: 900 };
		const view = { center: { lng: -40, lat: 45 }, zoom: 2.3, bearing: 0, pitch: 0 };
		expect(countInView(places, view, screen)).toBe(3);
		expect(countInView(places, { ...view, center: { lng: 10, lat: 50 }, zoom: 9 }, screen)).toBe(2);
		expect(countInView(directions([]), view, screen)).toBe(0);
	});
});

describe('isInView', () => {
	const world = { center: { lng: 0, lat: 20 }, zoom: 2, bearing: 0, height: 900 };
	const street = { center: { lng: 8, lat: 50 }, zoom: 16, bearing: 0, height: 900 };

	it('hides the far side of the globe', () => {
		expect(isInView({ lng: 30, lat: 10 }, world, 0)).toBe(true);
		expect(isInView({ lng: 170, lat: 10 }, world, 0)).toBe(false);
	});

	it('hides what lies behind a tilted camera', () => {
		expect(isInView({ lng: 8, lat: 50 }, street, 62)).toBe(true);
		expect(isInView({ lng: 8, lat: 50.01 }, street, 62)).toBe(true);
		expect(isInView({ lng: 8, lat: 49.97 }, street, 62)).toBe(false);
		expect(isInView({ lng: 8, lat: 49.97 }, { ...street, bearing: 180 }, 62)).toBe(true);
	});
});

describe('clusterZoom', () => {
	it('splits the cluster and always moves visibly', () => {
		expect(clusterZoom(5, 2)).toBe(5);
		expect(clusterZoom(3, 2.57)).toBeCloseTo(4.07);
	});
});

describe('flightDuration', () => {
	const at = (lng: number, lat: number, zoom: number) => ({ center: { lng, lat }, zoom });

	it('stays within 1.8 and 2.6 seconds and grows with the distance', () => {
		const none = flightDuration(at(8, 50, 10), at(8, 50, 10));
		const near = flightDuration(at(8, 50, 10), at(9, 50, 12));
		const far = flightDuration(at(-77, 39, 12), at(139, 35, 12));
		expect(none).toBeCloseTo(1800, 0);
		expect(near).toBeGreaterThan(none);
		expect(far).toBeGreaterThan(near);
		expect(flightDuration(at(0, 0, 1), at(180, 0, 18))).toBe(2600);
	});
});
