/** A searchable point, latitude first as map searches expect. */
export interface Coordinates {
	lat: number;
	lon: number;
}

const NUMBER = '[+-]?(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const COORDINATES = new RegExp(
	`^\\s*(${NUMBER})\\s*°?\\s*([NS])?\\s*(?:,|\\s+)\\s*(${NUMBER})\\s*°?\\s*([EW])?\\s*$`,
	'i'
);

/** `52.5200, 13.4050` or `52.5200N 13.4050E`. Latitude comes first. */
export function parseCoordinates(text: string): Coordinates | null {
	const match = COORDINATES.exec(text);
	if (!match) return null;
	const [, rawLat, latSide, rawLon, lonSide] = match;
	if (!rawLat || !rawLon) return null;
	const latitude = Number(rawLat);
	const longitude = Number(rawLon);
	if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
	const lat = latSide ? Math.abs(latitude) * (latSide.toUpperCase() === 'S' ? -1 : 1) : latitude;
	const lon = lonSide ? Math.abs(longitude) * (lonSide.toUpperCase() === 'W' ? -1 : 1) : longitude;
	if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return null;
	return { lat, lon };
}
