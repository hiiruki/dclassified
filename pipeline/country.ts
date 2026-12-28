import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import { contains, createShape, distanceToShape, type LonLat, nearBbox, type Ring } from './geo.ts';

/** How far off the drawn coastline a point still belongs to the nearest country. */
const OFFSHORE_M = 20_000;
/** How far the drawn borders can be off, seen at a Kosovo border town drawn into North Macedonia. */
const BORDER_M = 2_000;

/**
 * Natural Earth units without an ISO code of their own, by GU_A3. ISO 3166-1 has no code for them
 * either, so they take the code of the country ISO places them in.
 */
export const WITHOUT_ISO: Record<string, string> = {
	CYN: 'CY',
	CNM: 'CY',
	ESB: 'CY',
	WSB: 'CY',
	SOL: 'SO',
	USG: 'CU',
	KNX: 'KR',
	KNZ: 'KP'
};

export type NaturalEarth = FeatureCollection<
	Polygon | MultiPolygon,
	{ GU_A3: string; ISO_A2_EH: string }
>;
/** `tagged` is the country the source itself names, which settles points at a border. */
export type LocateCountry = (point: LonLat, tagged?: string) => string | null;

export function createCountryLocator(units: NaturalEarth): LocateCountry {
	const parts = units.features.flatMap(({ properties, geometry }) => {
		const code =
			properties.ISO_A2_EH === '-99' ? WITHOUT_ISO[properties.GU_A3] : properties.ISO_A2_EH;
		if (!code) return [];
		const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
		return polygons.map(([outer, ...holes]) => ({
			code,
			shape: createShape([outer as Ring], holes as Ring[])
		}));
	});

	return (point, tagged) => {
		const near = parts.filter(({ shape }) => nearBbox(shape.bbox, point, OFFSHORE_M));
		const isTagged = near.some(
			({ code, shape }) => code === tagged && distanceToShape(shape, point) <= BORDER_M
		);
		if (tagged && isTagged) return tagged;

		const inside = near.find(({ shape }) => contains(shape, point));
		if (inside) return inside.code;

		let nearest: string | null = null;
		let limit = OFFSHORE_M;
		for (const { code, shape } of near) {
			const meters = distanceToShape(shape, point);
			if (meters > limit) continue;
			nearest = code;
			limit = meters;
		}
		return nearest;
	};
}
