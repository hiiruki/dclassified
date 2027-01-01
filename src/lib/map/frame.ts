import type { Site } from '#lib/data/sites.ts';
import {
	autoPitch,
	createEye,
	directions,
	type LngLat,
	placeAt,
	placeOf,
	planLatitude,
	planLeastZoom,
	planShare,
	pose,
	rad,
	type View,
	worldZoom,
	zoomOfPlace
} from './camera.ts';

interface Screen {
	width: number;
	height: number;
	/** Pixels covered by panels */
	covered: { top: number; right: number; bottom: number; left: number };
}

/** Farther from the center than this, a place is squeezed against the edge of the globe. */
const WIDEST = Math.cos(rad(70));
const WORLD_LATITUDES = [-20, 0, 20, 30, 45];

/** The middle of the smallest circle on the globe that holds every place, closely enough. */
function middleOf(places: Float64Array): [number, number, number] {
	let [x = 0, y = 0, z = 0] = places;
	for (let step = 2; step < 60; step++) {
		let farthest = 0;
		let least = Number.POSITIVE_INFINITY;
		for (let i = 0; i < places.length; i += 3) {
			const near =
				(places[i] as number) * x + (places[i + 1] as number) * y + (places[i + 2] as number) * z;
			if (near < least) {
				least = near;
				farthest = i;
			}
		}
		x += ((places[farthest] as number) - x) / step;
		y += ((places[farthest + 1] as number) - y) / step;
		z += ((places[farthest + 2] as number) - z) / step;
		const length = Math.hypot(x, y, z);
		// Places on opposite sides of the earth have no middle. Any will do, it holds not all of them.
		if (length < 1e-6) return [1, 0, 0];
		x /= length;
		y /= length;
		z /= length;
	}
	return [x, y, z];
}

/** The side of the globe that shows the most of these places, and those as centrally as it can. */
function busiestSide(places: Float64Array): LngLat {
	let best: LngLat = { lng: 0, lat: 0 };
	let most = Number.NEGATIVE_INFINITY;
	for (const lat of WORLD_LATITUDES) {
		for (let lng = -180; lng < 180; lng += 10) {
			const [x = 0, y = 0, z = 0] = directions([[lng, lat]]);
			let score = 0;
			for (let i = 0; i < places.length; i += 3) {
				const near =
					(places[i] as number) * x + (places[i + 1] as number) * y + (places[i + 2] as number) * z;
				if (near > WIDEST) score += 1 + near / 10;
			}
			if (score > most) {
				most = score;
				best = { lng, lat };
			}
		}
	}
	return best;
}

/** The view of the flat map that fits these places into a part of the screen. */
function planOf(
	positions: [lng: number, lat: number][],
	free: { width: number; height: number },
	closest: number
): View {
	const lngs = positions.map(([lng]) => lng).sort((a, b) => a - b);
	// They start east of the widest gap between them, which can hold the antimeridian or not.
	let west = lngs[0] as number;
	let gap = west + 360 - (lngs.at(-1) as number);
	lngs.forEach((lng, i) => {
		const before = lngs[i - 1];
		if (before === undefined || lng - before <= gap) return;
		gap = lng - before;
		west = lng;
	});
	const shares = positions.map(([, lat]) => planShare(lat));
	const north = Math.min(...shares);
	const south = Math.max(...shares);
	const size = Math.min((free.width * 360) / (360 - gap), free.height / (south - north));
	const lng = west + (360 - gap) / 2;
	return {
		center: { lng: lng > 180 ? lng - 360 : lng, lat: planLatitude((north + south) / 2) },
		zoom: Math.min(closest, Math.log2(size / 512)),
		bearing: 0,
		pitch: 0
	};
}

/**
 * The view, before its pose, in which all of these sites are in the free part of the screen, as
 * close as their locations are known. The whole globe when they are spread too far for that. Null
 * without sites.
 */
function viewOf(sites: Site[], { width, height, covered }: Screen, flat: boolean): View | null {
	const points = new Map<string, Site>();
	for (const site of sites) {
		const key = site.position.join();
		const other = points.get(key);
		// As on the map: the vaguest location speaks for all sites on one point.
		if (!other || zoomOfPlace(site.precision) < zoomOfPlace(other.precision)) points.set(key, site);
	}
	if (points.size === 0) return null;

	const free = {
		width: Math.max(80, width - covered.left - covered.right),
		height: Math.max(80, height - covered.top - covered.bottom)
	};
	const shift = {
		x: (covered.left - covered.right) / 2,
		y: (covered.top - covered.bottom) / 2
	};
	const margin = Math.min(56, Math.min(free.width, free.height) * 0.12);
	const positions = [...points.values()].map(({ position }) => position);
	const places = directions(positions);
	const closest = Math.max(...[...points.values()].map(({ precision }) => zoomOfPlace(precision)));
	const busiest = () => busiestSide(directions(sites.map(({ position }) => position)));
	if (flat) {
		const inner = { width: free.width - 2 * margin, height: free.height - 2 * margin };
		const view = planOf(positions, inner, closest);
		const least = planLeastZoom(height);
		return view.zoom < least ? { ...view, center: busiest(), zoom: least } : view;
	}
	const middle = middleOf(places);

	/** The view at a zoom that centers what the camera sees of the places, null if they do not fit. */
	function viewAt(zoom: number, start: LngLat): View | null {
		let center = start;
		for (let round = 0; round < 6; round++) {
			const view = { center, zoom, bearing: 0, pitch: autoPitch(zoom) };
			const posed = pose(view, shift, height);
			const see = createEye({ ...posed, height }, posed.pitch);
			let [west, east, north, south] = [1e9, -1e9, 1e9, -1e9];
			for (let i = 0; i < places.length; i += 3) {
				const at = see(places[i] as number, places[i + 1] as number, places[i + 2] as number);
				if (!at) return null;
				west = Math.min(west, at.x);
				east = Math.max(east, at.x);
				north = Math.min(north, at.y);
				south = Math.max(south, at.y);
			}
			const off = { x: (west + east) / 2, y: (north + south) / 2 };
			if (Math.hypot(off.x - shift.x, off.y - shift.y) < 1) {
				const fits =
					east - west <= free.width - 2 * margin && south - north <= free.height - 2 * margin;
				const lng = ((((center.lng + 180) % 360) + 360) % 360) - 180;
				return fits ? { ...view, center: { lng, lat: center.lat } } : null;
			}
			const next = placeAt(off, { ...posed, height }, posed.pitch);
			if (!next || Math.abs(next.lat) > 85) return null;
			center = next;
		}
		// The last corrections are too small to matter, unless the places are far too close.
		return null;
	}

	let least = 1;
	for (let i = 0; i < places.length; i += 3) {
		const near =
			(places[i] as number) * middle[0] +
			(places[i + 1] as number) * middle[1] +
			(places[i + 2] as number) * middle[2];
		least = Math.min(least, near);
	}
	const world = (center: LngLat): View => {
		const size = Math.min(free.width, free.height);
		// A globe smaller than its way to the free part cannot be put there by aiming beside it.
		const small = size * 0.4 < Math.hypot(shift.x, shift.y);
		const zoom = worldZoom(small ? width : size, height, center.lat);
		return { center, zoom, bearing: 0, pitch: autoPitch(zoom) };
	};
	const start = placeOf(middle);
	let best: View | null = null;
	if (least > WIDEST) {
		// The panels can leave so little that the first zooms cannot be aimed beside them.
		for (let zoom = world(start).zoom; !best && zoom < closest; zoom += 0.5) {
			best = viewAt(zoom, start);
		}
	}
	if (!best) return world(busiest());

	let far = best.zoom;
	let near = Math.max(far, closest);
	const nearest = viewAt(near, best.center);
	if (nearest) return nearest;
	for (let round = 0; round < 14; round++) {
		const zoom = (far + near) / 2;
		const view = viewAt(zoom, best.center);
		if (view) {
			best = view;
			far = zoom;
		} else near = zoom;
	}
	return best;
}

/** Fewer sites than this are all shown, however far apart. */
const MANY = 100;
/** Zoom levels that leaving out a few far sites has to gain: a map one and a half times as large. */
const CLEARLY_CLOSER = Math.log2(1.5);

/** The sites without the few, at most one in a hundred, that lie apart from the others. */
function withoutFar(sites: Site[]): Site[] {
	const places = directions(sites.map(({ position }) => position));
	const sum: [number, number, number] = [0, 0, 0];
	places.forEach((value, i) => {
		sum[i % 3] = (sum[i % 3] as number) + value;
	});
	const length = Math.hypot(...sum) || 1;
	const byDistance = sites
		.map((site, i) => {
			const [x = 0, y = 0, z = 0] = places.subarray(i * 3, i * 3 + 3);
			const near = (x * sum[0] + y * sum[1] + z * sum[2]) / length;
			return { site, away: Math.acos(Math.min(1, near)) };
		})
		.sort((a, b) => a.away - b.away);
	const away = (i: number) => byDistance[i]?.away ?? 0;

	// Apart is what lies beyond the widest gap.
	let kept = sites.length;
	let widest = 0;
	for (let i = sites.length - 1; i >= sites.length * 0.99; i--) {
		const gap = away(i) - away(i - 1);
		if (gap > widest) {
			widest = gap;
			kept = i;
		}
	}
	return byDistance.slice(0, kept).map(({ site }) => site);
}

/**
 * The view, before its pose, that shows these sites in the free part of the screen. Of many sites it
 * leaves out the few that lie far away, if that brings the others clearly closer.
 */
export function frameView(sites: Site[], screen: Screen, flat = false): View | null {
	const all = viewOf(sites, screen, flat);
	if (!all || sites.length < MANY) return all;
	const most = viewOf(withoutFar(sites), screen, flat);
	return most && most.zoom - all.zoom >= CLEARLY_CLOSER ? most : all;
}
