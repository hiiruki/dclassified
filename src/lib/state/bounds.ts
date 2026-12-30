import type { Site } from '#lib/data/sites.ts';

/** The part of the map currently in view, in degrees. It wraps the antimeridian when west > east. */
export interface Bounds {
	west: number;
	south: number;
	east: number;
	north: number;
}

export function readBounds(params: URLSearchParams): Bounds | null {
	const raw = params.get('bbox');
	if (!raw) return null;
	const parts = raw.split(',').map(Number);
	if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) return null;
	const [west, south, east, north] = parts as [number, number, number, number];
	if (west < -180 || west > 180 || east < -180 || east > 180) return null;
	if (south < -90 || south > 90 || north < -90 || north > 90 || south > north) return null;
	return { west, south, east, north };
}

const format = (value: number) => String(Number(value.toFixed(5)));

export function boundsText({ west, south, east, north }: Bounds): string {
	return [west, south, east, north].map(format).join(',');
}

export function writeBounds(params: URLSearchParams, bounds: Bounds | null): void {
	if (bounds) params.set('bbox', boundsText(bounds));
	else params.delete('bbox');
}

/** A site lies inside the view. Bounds crossing the antimeridian have west > east. */
export function inBounds(site: Pick<Site, 'position'>, bounds: Bounds): boolean {
	const [lon, lat] = site.position;
	if (lat < bounds.south || lat > bounds.north) return false;
	return bounds.west <= bounds.east
		? lon >= bounds.west && lon <= bounds.east
		: lon >= bounds.west || lon <= bounds.east;
}
