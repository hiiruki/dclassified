import type { Precision } from '#lib/data/schema.ts';

/** Below this zoom the globe is seen straight on. */
const FLAT_ZOOM = 4.5;
const STEEP_ZOOM = 10;
const STEEP_PITCH = 62;
/** The hash keeps whole degrees, so a restored automatic pitch is off by up to half of one. */
const SAME_PITCH = 0.6;

function smoothstep(from: number, to: number, value: number): number {
	const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
	return t * t * (3 - 2 * t);
}

/** The pitch a zoom level is seen at until the user tilts by hand. */
export function autoPitch(zoom: number): number {
	return STEEP_PITCH * smoothstep(FLAT_ZOOM, STEEP_ZOOM, zoom);
}

/**
 * Decides the pitch to draw. Movements leave the pitch alone unless someone asks for another one,
 * so a changed pitch is a deliberate tilt: a drag, a key, or a camera restored from the URL.
 */
export function createTilt() {
	/** `adopted` when nobody asked for it: then it only ever flattens the automatic pitch. */
	let manual: { pitch: number; zoom: number; adopted?: boolean } | null = null;
	let last: number | null = null;

	return {
		/** @param pitch the pitch the movement asks for */
		draw(pitch: number, zoom: number): number {
			const auto = autoPitch(zoom);
			if (last === null || Math.abs(pitch - last) > 0.01) {
				manual =
					Math.abs(pitch - auto) < SAME_PITCH ? null : { pitch, zoom: Math.min(zoom, FLAT_ZOOM) };
			}
			if (last !== null) last = pitch;
			if (manual?.adopted && manual.pitch >= auto) manual = null;
			if (!manual) return auto;
			// Zooming out to the world eases a manual tilt away, then hands back to the curve.
			const drawn = manual.pitch * smoothstep(manual.zoom - 1, manual.zoom, zoom);
			if (drawn === 0 && auto === 0) manual = null;
			return drawn;
		},
		/** The camera came to rest at this pitch. Until the first call every pitch counts as asked for. */
		settle(pitch: number): void {
			last = pitch;
		},
		/** The camera was brought to this pitch by a link, or to make room for a panel. */
		adopt(pitch: number, zoom: number): void {
			last = pitch;
			const off = pitch - autoPitch(zoom);
			manual =
				Math.abs(off) < SAME_PITCH
					? null
					: { pitch, zoom: Math.min(zoom, FLAT_ZOOM), adopted: off < 0 };
		},
		/** Forget any later manual tilt; the flat mode uses this when leaving its own camera. */
		reset(): void {
			manual = null;
			last = null;
		},
		isManual: () => manual !== null
	};
}

export interface LngLat {
	lng: number;
	lat: number;
}

export interface View {
	center: LngLat;
	zoom: number;
	bearing: number;
	pitch: number;
}

interface Globe {
	center: LngLat;
	zoom: number;
	bearing: number;
	/** Map height in pixels */
	height: number;
}

const RAD = Math.PI / 180;
export const rad = (degrees: number): number => degrees * RAD;
/** Leaves room to tilt by hand past the automatic pitch. */
export const MAX_PITCH = 75;

/**
 * The place under a screen point, given in pixels right of and below the center. Null when the
 * point looks past the globe.
 */
export function placeAt(
	point: { x: number; y: number },
	{ center, zoom, bearing, height }: Globe,
	pitch: number
): LngLat | null {
	const lat = center.lat * RAD;
	const radius = globeRadius(zoom, center.lat);
	const distance = cameraDistance(height);
	const sin = Math.sin(pitch * RAD);
	const cos = Math.cos(pitch * RAD);
	// Origin in the globe's center; axes: screen right, forward along the ground, up at the center.
	const camera = { forward: -distance * sin, up: radius + distance * cos };
	const ray = {
		right: point.x,
		forward: distance * sin - point.y * cos,
		up: -distance * cos - point.y * sin
	};
	const a = ray.right ** 2 + ray.forward ** 2 + ray.up ** 2;
	const b = camera.forward * ray.forward + camera.up * ray.up;
	const c = distance * (distance + 2 * radius * cos);
	const root = b * b - a * c;
	if (root < 0) return null;
	const t = c / (Math.sqrt(root) - b);

	const right = t * ray.right;
	const forward = camera.forward + t * ray.forward;
	const up = camera.up + t * ray.up;
	const east = right * Math.cos(bearing * RAD) + forward * Math.sin(bearing * RAD);
	const north = forward * Math.cos(bearing * RAD) - right * Math.sin(bearing * RAD);
	const inward = up * Math.cos(lat) - north * Math.sin(lat);
	return {
		lng: center.lng + Math.atan2(east, inward) / RAD,
		lat: Math.asin((up * Math.sin(lat) + north * Math.cos(lat)) / radius) / RAD
	};
}

/** The center that shows the same place under a screen point at another pitch. */
export function holdAnchor(
	point: { x: number; y: number },
	view: Globe,
	fromPitch: number,
	toPitch: number
): LngLat {
	const place = placeAt(point, view, fromPitch);
	return place ? centerFor(place, point, view, toPitch) : view.center;
}

/** The center that shows a place under a screen point. The view's own is the first guess. */
function centerFor(
	place: LngLat,
	point: { x: number; y: number },
	view: Globe,
	pitch: number
): LngLat {
	let center = view.center;
	// Moving the center moves the seen place by almost the same amount, so this settles fast.
	for (let i = 0; i < 6; i++) {
		const seen = placeAt(point, { ...view, center }, pitch);
		if (!seen) return view.center;
		center = { lng: center.lng + place.lng - seen.lng, lat: center.lat + place.lat - seen.lat };
		if (Math.abs(center.lat) > 85) return view.center;
	}
	return center;
}

/**
 * Turns the camera so that the place in the center of a view appears beside it, by a number of
 * pixels right of and below the center. The camera keeps its height and its angle to that place, so
 * a building is seen the same wherever on the screen it stands.
 */
export function pose(view: View, shift: { x: number; y: number }, height: number): View {
	if (shift.x === 0 && shift.y === 0) return view;
	const distance = cameraDistance(height);
	const down = Math.cos(view.pitch * RAD);
	const ray = Math.hypot(shift.x, shift.y, distance);
	const steepness = Math.acos(Math.min(1, (down * ray) / Math.hypot(shift.y, distance)));
	const pitch = Math.min(MAX_PITCH, Math.max(0, (Math.atan2(shift.y, distance) + steepness) / RAD));
	const zoom = view.zoom + Math.log2(Math.cos(pitch * RAD) / down);
	const { center, bearing } = view;
	return {
		center: centerFor(center, shift, { center, zoom, bearing, height }, pitch),
		zoom,
		bearing,
		pitch
	};
}

/** Width and height of the flat map in pixels */
const planSize = (zoom: number): number => 512 * 2 ** zoom;

/** Share of the flat map above a latitude, given as its sine, and the latitude below such a share. */
const shareAbove = (sine: number): number =>
	0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI);
export const planShare = (latitude: number): number => shareAbove(Math.sin(latitude * RAD));
export const planLatitude = (share: number): number =>
	Math.atan(Math.sinh(Math.PI * (1 - 2 * share))) / RAD;

/** The same meridian, counted so that it is at most half a turn from another one. */
export const nearestLng = (lng: number, to: number): number =>
	lng + 360 * Math.round((to - lng) / 360);

/** `pose` on the flat map, which only has to move. */
export function planPose({ center, zoom }: View, shift: { x: number; y: number }): View {
	const size = planSize(zoom);
	return {
		center: {
			lng: center.lng - (shift.x / size) * 360,
			lat: planLatitude(planShare(center.lat) - shift.y / size)
		},
		zoom,
		bearing: 0,
		pitch: 0
	};
}

/** `createEye` on the flat map, which hides nothing. Of its repeated worlds it sees the nearest. */
export function createPlanEye({ center, zoom }: Pick<View, 'center' | 'zoom'>) {
	const size = planSize(zoom);
	const middle = planShare(center.lat);
	return (x: number, y: number, z: number): { x: number; y: number } => {
		const turns = (Math.atan2(y, x) / RAD - center.lng) / 360;
		return { x: (turns - Math.round(turns)) * size, y: (shareAbove(z) - middle) * size };
	};
}

/** The zoom at which the flat map spans the longer side of the screen: every place, once. */
export const planWorldZoom = (width: number, height: number): number =>
	Math.log2(Math.max(width, height) / 512);

/** MapLibre shows nothing above and below the flat map, so it goes no farther out than this. */
export const planLeastZoom = (height: number): number => Math.log2(height / 512);
/** The globe grows toward the poles so that its center matches the Mercator scale of the zoom. */
const globeRadius = (zoom: number, latitude: number) =>
	(512 * 2 ** zoom) / (2 * Math.PI * Math.cos(latitude * RAD));

/** MapLibre's default field of view puts the camera 1.5 map heights from the center. */
export const cameraDistance = (height: number) => height * 1.5;

/** The zoom at which the whole globe fills most of the shorter side of the screen. */
export function worldZoom(width: number, height: number, latitude: number): number {
	const seen = Math.min(width, height) * 0.43;
	const distance = cameraDistance(height);
	// The camera sees less than half of a sphere: solve the silhouette for the sphere's radius.
	const radius = (seen * (seen + Math.hypot(seen, distance))) / distance;
	return Math.log2(radius / globeRadius(0, latitude));
}

/** Where a place can be seen, and never closer than its location is known. */
const PLACE_ZOOM: Record<Precision, number> = { building: 16, address: 16, city: 10, country: 5 };

export const zoomOfPlace = (precision: Precision): number => PLACE_ZOOM[precision];

/**
 * The zoom that shows a place. Null when the camera is already as close as that: choosing a marker
 * never leads outward.
 */
export function placeZoom(precision: Precision, zoom: number): number | null {
	const target = zoomOfPlace(precision);
	// A flight can end a rounding error short of its target.
	return zoom < target - 0.01 ? target : null;
}

/** Closer than this a mark on a vague location would look like a precise spot. */
export const AREA_MARK_ZOOM = { city: 13, country: 9 };

/**
 * The zoom at which a building fills about half of the shorter side of the screen.
 *
 * @param reach meters from the site to the farthest corner, null when the outline is not known
 */
export function buildingZoom(
	reach: number | null,
	latitude: number,
	screen: { width: number; height: number }
): number {
	if (reach === null) return 16.5;
	// Panels can cover everything for a moment, while the screen turns.
	const pixels = Math.max(1, Math.min(screen.width, screen.height)) * 0.55;
	const zoom = Math.log2(pixels / (2 * reach * pixelsPerMeter(0, latitude)));
	// Buildings fade in from 14; past 18 a small one loses its surroundings.
	return Math.min(18, Math.max(14.5, zoom));
}

/** On the ground in the center of the map */
export const pixelsPerMeter = (zoom: number, latitude: number): number =>
	(512 * 2 ** zoom) / (EQUATOR * Math.cos(latitude * RAD));

/** Meters */
const EQUATOR = 40_075_017;

/** Clockwise, in degrees per second */
const ORBIT_SPEED = 8;

/**
 * Degrees to turn between two frames, given in milliseconds. A long gap is a hidden tab or a stall:
 * the orbit goes on from where it was instead of jumping ahead.
 */
export const orbitStep = (from: number, to: number): number =>
	(ORBIT_SPEED * Math.min(100, Math.max(0, to - from))) / 1000;

/** Places as unit vectors from the center of the earth, one after the other. */
export function directions(positions: [lng: number, lat: number][]): Float64Array {
	const all = new Float64Array(positions.length * 3);
	positions.forEach(([lng, lat], i) => {
		const across = Math.cos(lat * RAD);
		all[i * 3] = across * Math.cos(lng * RAD);
		all[i * 3 + 1] = across * Math.sin(lng * RAD);
		all[i * 3 + 2] = Math.sin(lat * RAD);
	});
	return all;
}

export const placeOf = ([x, y, z]: [number, number, number]): LngLat => ({
	lng: Math.atan2(y, x) / RAD,
	lat: Math.asin(z) / RAD
});

/**
 * Where a camera sees places, given as unit vectors: pixels right of and below its center. Null for
 * what is behind it or on the far side of the globe. The reverse of `placeAt`.
 */
export function createEye({ center, zoom, bearing, height }: Globe, pitch: number) {
	const radius = globeRadius(zoom, center.lat);
	const distance = cameraDistance(height);
	const sin = Math.sin(pitch * RAD);
	const cos = Math.cos(pitch * RAD);
	const [sinLat, cosLat] = [Math.sin(center.lat * RAD), Math.cos(center.lat * RAD)];
	const [sinLng, cosLng] = [Math.sin(center.lng * RAD), Math.cos(center.lng * RAD)];
	const [sinTurn, cosTurn] = [Math.sin(bearing * RAD), Math.cos(bearing * RAD)];

	// East, north and up at the center, turned so that forward is where the camera looks.
	const up = [cosLat * cosLng, cosLat * sinLng, sinLat] as const;
	const north = [-sinLat * cosLng, -sinLat * sinLng, cosLat] as const;
	const east = [-sinLng, cosLng, 0] as const;
	const mix = (a: readonly number[], p: number, b: readonly number[], q: number) =>
		[0, 1, 2].map((i) => (a[i] as number) * p + (b[i] as number) * q) as [number, number, number];
	const right = mix(east, cosTurn, north, -sinTurn);
	const forward = mix(north, cosTurn, east, sinTurn);
	const camera = mix(up, radius + distance * cos, forward, -distance * sin);
	const ahead = mix(forward, sin, up, -cos);
	const down = mix(forward, -cos, up, -sin);
	const dot = (a: readonly [number, number, number], b: readonly [number, number, number]) =>
		a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
	const cameraAhead = dot(camera, ahead);
	const cameraDown = dot(camera, down);

	return (x: number, y: number, z: number): { x: number; y: number } | null => {
		if (x * camera[0] + y * camera[1] + z * camera[2] <= radius) return null;
		const depth = radius * (x * ahead[0] + y * ahead[1] + z * ahead[2]) - cameraAhead;
		if (depth <= 0) return null;
		const scale = distance / depth;
		return {
			x: radius * (x * right[0] + y * right[1] + z * right[2]) * scale,
			y: (radius * (x * down[0] + y * down[1] + z * down[2]) - cameraDown) * scale
		};
	};
}

/** How many of the places a camera has on its screen. */
export function countInView(
	places: Float64Array,
	view: View,
	screen: { width: number; height: number },
	flat = false
): number {
	const see = flat
		? createPlanEye(view)
		: createEye({ ...view, height: screen.height }, view.pitch);
	let count = 0;
	for (let i = 0; i < places.length; i += 3) {
		const at = see(places[i] as number, places[i + 1] as number, places[i + 2] as number);
		if (at && Math.abs(at.x) <= screen.width / 2 && Math.abs(at.y) <= screen.height / 2) count++;
	}
	return count;
}

/** Whether a place is in front of the camera and on the near side of the globe. */
export function isInView({ lng, lat }: LngLat, camera: Globe, pitch: number): boolean {
	const [x = 0, y = 0, z = 0] = directions([[lng, lat]]);
	return createEye(camera, pitch)(x, y, z) !== null;
}

/** As far as it takes to split the cluster, but always a move the eye can follow. */
export const clusterZoom = (expansion: number, zoom: number): number =>
	Math.max(expansion, zoom + 1.5);

/** 1.8 s next door, 2.6 s from a quarter of the world away or from the globe to a street. */
export function flightDuration(
	from: Pick<View, 'center' | 'zoom'>,
	to: Pick<View, 'center' | 'zoom'>
): number {
	const lat1 = from.center.lat * RAD;
	const lat2 = to.center.lat * RAD;
	const cosine =
		Math.sin(lat1) * Math.sin(lat2) +
		Math.cos(lat1) * Math.cos(lat2) * Math.cos((to.center.lng - from.center.lng) * RAD);
	const quarters = Math.acos(Math.min(1, Math.max(-1, cosine))) / (Math.PI / 2);
	const zooms = Math.abs(to.zoom - from.zoom) / 12;
	return 1800 + 800 * Math.min(1, Math.max(quarters, zooms));
}

export const easeOut = (t: number): number => 1 - (1 - t) ** 3;

/** A number that eases to its target in real time. */
export function createGlide(value: number) {
	let from = value;
	let target = value;
	let start = 0;
	let duration = 0;
	const left = () => Math.max(0, start + duration - performance.now());
	const now = () =>
		left() === 0 ? target : from + (target - from) * easeOut(1 - left() / duration);
	return {
		now,
		target: () => target,
		/** Milliseconds until it is there */
		left,
		to(next: number, milliseconds: number) {
			from = now();
			target = next;
			start = performance.now();
			duration = milliseconds;
		}
	};
}
