export type LonLat = [lon: number, lat: number];
export type Ring = LonLat[];
/** Rings by ISO country code, encoded and joined with a space. '' is land without a code. */
export type Borders = Record<string, string>;

/** Steps per degree in `borders.json`, about 100 m each. */
export const SCALE = 1000;
/** The part of the 1200x630 picture that a country is fitted into; the text is left of it. */
export const STAGE = { x: 540, y: 54, width: 600, height: 522 };

const RAD = Math.PI / 180;

/** Google's polyline encoding: printable and small. */
export function encodeRing(ring: Ring): string {
	let text = '';
	let previous: LonLat = [0, 0];
	for (const point of ring) {
		for (const axis of [0, 1] as const) {
			const step = Math.round(point[axis] * SCALE) - Math.round(previous[axis] * SCALE);
			let rest = step < 0 ? ~(step << 1) : step << 1;
			for (; rest >= 32; rest >>= 5) text += String.fromCharCode((32 | (rest & 31)) + 63);
			text += String.fromCharCode(rest + 63);
		}
		previous = point;
	}
	return text;
}

export function decodeRing(text: string): Ring {
	const numbers: number[] = [];
	let value = 0;
	let shift = 0;
	for (let i = 0; i < text.length; i++) {
		const byte = text.charCodeAt(i) - 63;
		value |= (byte & 31) << shift;
		shift += 5;
		if (byte >= 32) continue;
		numbers.push(value & 1 ? ~(value >> 1) : value >> 1);
		value = 0;
		shift = 0;
	}
	const ring: Ring = [];
	let [lon, lat] = [0, 0];
	for (let i = 0; i < numbers.length; i += 2) {
		lon += numbers[i] ?? 0;
		lat += numbers[i + 1] ?? 0;
		ring.push([lon / SCALE, lat / SCALE]);
	}
	return ring;
}

interface Place {
	x: number;
	y: number;
	/** Not behind the horizon */
	visible: boolean;
}

/**
 * Both look straight down at the centre, so no country is skewed and the antimeridian is a place
 * like any other. The globe is seen from far away; the flat one keeps areas true.
 */
function project(center: LonLat, kind: 'globe' | 'flat'): (point: LonLat) => Place {
	const [lon0, lat0] = [center[0] * RAD, center[1] * RAD];
	const [sin0, cos0] = [Math.sin(lat0), Math.cos(lat0)];
	return ([lon, lat]) => {
		const [l, p] = [lon * RAD - lon0, lat * RAD];
		const cos = sin0 * Math.sin(p) + cos0 * Math.cos(p) * Math.cos(l);
		let x = Math.cos(p) * Math.sin(l);
		let y = -(cos0 * Math.sin(p) - sin0 * Math.cos(p) * Math.cos(l));
		const visible = cos > 0;
		if (kind === 'flat') {
			const k = Math.sqrt(2 / (1 + Math.max(cos, 0)));
			[x, y] = [x * k, y * k];
		}
		if (!visible) {
			// Behind the horizon: on its edge, so that land ends there.
			const reach = (kind === 'flat' ? Math.SQRT2 : 1) / (Math.hypot(x, y) || 1);
			[x, y] = [x * reach, y * reach];
		}
		return { x: x / RAD, y: y / RAD, visible };
	};
}

export interface Frame {
	/** Degrees per pixel at the centre */
	pixel: number;
	toPixel(point: LonLat): Place;
	/** Whether a point is in the picture or just outside it. */
	sees(point: LonLat): boolean;
}

/** Mean direction, which also works across the antimeridian. */
function middle(points: LonLat[]): LonLat {
	let [x, y, z] = [0, 0, 0];
	for (const [lon, lat] of points) {
		x += Math.cos(lat * RAD) * Math.cos(lon * RAD);
		y += Math.cos(lat * RAD) * Math.sin(lon * RAD);
		z += Math.sin(lat * RAD);
	}
	return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD];
}

interface Extent {
	center: LonLat;
	width: number;
	height: number;
}

function extentOf(points: LonLat[]): Extent {
	let center = middle(points);
	for (let round = 0; ; round++) {
		const to = project(center, 'flat');
		let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
		for (const point of points) {
			const { x, y } = to(point);
			left = Math.min(left, x);
			right = Math.max(right, x);
			top = Math.min(top, y);
			bottom = Math.max(bottom, y);
		}
		if (round === 4) return { center, width: right - left, height: bottom - top };
		const [lon, lat] = center;
		center = [
			lon + (left + right) / 2 / Math.cos(lat * RAD),
			Math.max(-89, Math.min(89, lat - (top + bottom) / 2))
		];
	}
}

const pixelOf = ({ width, height }: Extent) =>
	Math.max(width / STAGE.width, height / STAGE.height, 0.0002);

function area(ring: Ring): number {
	let sum = 0;
	let [px, py] = ring.at(-1) ?? [0, 0];
	for (const [x, y] of ring) {
		sum += px * y - x * py;
		[px, py] = [x, y];
	}
	return Math.abs(sum / 2) * Math.cos(py * RAD);
}

export function contains(ring: Ring, [x, y]: LonLat): boolean {
	let inside = false;
	let [px, py] = ring.at(-1) ?? [0, 0];
	for (const [cx, cy] of ring) {
		if (cy > y !== py > y && x < ((px - cx) * (y - cy)) / (py - cy) + cx) inside = !inside;
		[px, py] = [cx, cy];
	}
	return inside;
}

/** Enough of a ring to measure how far it reaches. */
const outline = (ring: Ring): Ring => {
	const step = Math.ceil(ring.length / 80);
	return ring.filter((_, i) => i % step === 0);
};

/**
 * The view of a country: its largest part and every other of some size or with a good share of the
 * sites, then whatever else fits without making it much smaller. So the United States are framed
 * without Alaska, and a country of small islands with all of them.
 */
export function frameOf(rings: Ring[], sites: LonLat[]): Frame {
	const parts = rings
		.map((ring) => ({
			outline: outline(ring),
			area: area(ring),
			sites: sites.filter((site) => contains(ring, site)).length
		}))
		.sort((a, b) => b.area - a.area);
	const largest = parts[0]?.area ?? 0;
	const isScattered = largest < 0.3 * parts.reduce((sum, part) => sum + part.area, 0);
	const isMain = (part: (typeof parts)[number]) =>
		isScattered || part.area >= 0.3 * largest || part.sites > 0.05 * sites.length;

	let points = parts.filter(isMain).flatMap((part) => part.outline);
	// Few enough that each counts, also on an island too small for the borders.
	if (sites.length <= 20 || points.length === 0) points.push(...sites);
	let extent = extentOf(points);
	const limit = pixelOf(extent) * 1.2;
	for (const part of parts) {
		if (isMain(part)) continue;
		const next = [...points, ...part.outline];
		const wider = extentOf(next);
		if (pixelOf(wider) > limit) continue;
		points = next;
		extent = wider;
	}
	return createFrame(extent.center, pixelOf(extent), 'flat');
}

export function createFrame(center: LonLat, pixel: number, kind: 'globe' | 'flat'): Frame {
	const to = project(center, kind);
	const toPixel = (point: LonLat): Place => {
		const { x, y, visible } = to(point);
		return {
			x: STAGE.x + STAGE.width / 2 + x / pixel,
			y: STAGE.y + STAGE.height / 2 + y / pixel,
			visible
		};
	};
	return {
		pixel,
		toPixel,
		sees: (point) => {
			const { x, y, visible } = toPixel(point);
			return visible && x > -100 && x < 1300 && y > -100 && y < 730;
		}
	};
}
