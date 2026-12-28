// Makes the committed borders.json: `node scripts/social/build-borders.ts`. Run it again only for a
// new Natural Earth release. Source: Natural Earth 1:10m map units, public domain.
import { writeFileSync } from 'node:fs';
import type { Position } from 'geojson';
import { type NaturalEarth, WITHOUT_ISO } from '../../pipeline/country.ts';
import { type Borders, encodeRing, frameOf, type Ring, SCALE } from './geo.ts';

const URL =
	'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_10m_admin_0_map_units.geojson';

const response = await fetch(URL);
if (!response.ok) throw new Error(`Natural Earth answered ${response.status}`);
const units = (await response.json()) as NaturalEarth;

const toRing = (ring: Position[]): Ring => {
	const points = ring.map(([lon = 0, lat = 0]): [number, number] => [
		Math.round(lon * SCALE) / SCALE,
		Math.round(lat * SCALE) / SCALE
	]);
	// A closed ring repeats its first point, and rounding makes neighbours meet.
	return points.filter((point, i) => String(point) !== String(points.at(i - 1)));
};

const rings: { code: string; points: Ring }[] = units.features.flatMap(
	({ properties, geometry }) => {
		const code =
			properties.ISO_A2_EH === '-99' ? (WITHOUT_ISO[properties.GU_A3] ?? '') : properties.ISO_A2_EH;
		const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
		// A hole is one more ring: areas are filled where they overlap an odd number of times.
		return polygons
			.flat()
			.map((ring) => ({ code, points: toRing(ring) }))
			.filter(({ points }) => points.length > 2);
	}
);

// Detail follows use: a point is weighed by the closest view any country's image has of it.
const codes = [...new Set(rings.map(({ code }) => code))].filter(Boolean).sort();
const views = codes.map((code) =>
	frameOf(
		rings.filter((ring) => ring.code === code).map(({ points }) => points),
		[]
	)
);
const pixelAt = ([lon, lat]: Position): number => {
	let pixel = Infinity;
	for (const view of views) {
		if (view.pixel < pixel && view.sees([lon ?? 0, lat ?? 0])) pixel = view.pixel;
	}
	// Nothing is seen from farther away than the globe.
	return Math.min(pixel, 0.15);
};

// Neighbours share the points of their border. A point where the lines part has to stay, then both
// sides are simplified to the same line.
const neighbours = new Map<string, Set<string>>();
for (const { points } of rings) {
	points.forEach((point, i) => {
		const key = String(point);
		const known = neighbours.get(key) ?? new Set();
		neighbours.set(key, known);
		known.add(String(points.at(i - 1))).add(String(points[(i + 1) % points.length]));
	});
}

/** Visvalingam: drops the point whose triangle covers the fewest pixels until all are visible. */
function simplify(points: Ring): Ring {
	const kept = points.map((point) => ({
		point,
		pixel: pixelAt(point),
		fixed: (neighbours.get(String(point))?.size ?? 0) > 2
	}));
	const weigh = (i: number): number => {
		const [before, entry, after] = [kept.at(i - 1), kept[i], kept[(i + 1) % kept.length]];
		if (!before || !entry || !after || entry.fixed) return Infinity;
		const [[ax, ay], [x, y], [bx, by]] = [before.point, entry.point, after.point];
		const area = Math.abs((x - ax) * (by - ay) - (bx - ax) * (y - ay)) / 2;
		return (area * Math.cos((y * Math.PI) / 180)) / entry.pixel ** 2;
	};
	const weights = kept.map((_, i) => weigh(i));
	while (kept.length > 3) {
		let least = 0;
		for (let i = 1; i < weights.length; i++) {
			if ((weights[i] ?? 0) < (weights[least] ?? 0)) least = i;
		}
		if ((weights[least] ?? Infinity) >= 6) break;
		kept.splice(least, 1);
		weights.splice(least, 1);
		for (const i of [least - 1, least]) {
			const at = (i + kept.length) % kept.length;
			weights[at] = weigh(at);
		}
	}
	return kept.map(({ point }) => point);
}

const sizeOf = (points: Ring): number => {
	const xs = points.map(([x]) => x);
	const ys = points.map(([, y]) => y);
	return Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys);
};
const largest = new Map<string, number>();
for (const { code, points } of rings) {
	largest.set(code, Math.max(largest.get(code) ?? 0, sizeOf(points)));
}

const borders: Borders = {};
let count = 0;
for (const { code, points } of rings) {
	const size = sizeOf(points);
	// Specks, unless the country consists of them
	const [first] = points;
	if (!first || (size < 5 * pixelAt(first) && (largest.get(code) ?? 0) > 0.5)) continue;
	const simple = simplify(points);
	count += simple.length;
	borders[code] = `${borders[code] ? `${borders[code]} ` : ''}${encodeRing(simple)}`;
}
const sorted = Object.fromEntries(Object.entries(borders).sort(([a], [b]) => (a < b ? -1 : 1)));
const json = `${JSON.stringify(sorted, null, '\t')}\n`;
writeFileSync(new globalThis.URL('borders.json', import.meta.url), json);
console.log(`${codes.length} countries, ${count} points, ${json.length} bytes`);
