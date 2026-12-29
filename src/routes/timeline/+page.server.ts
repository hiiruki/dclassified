import { facilityPages } from '#lib/facility/records.ts';

export const csr = false;

export async function load() {
	const facilities = [...(await facilityPages()).values()].flatMap(({ removed, facility }) =>
		removed === null && facility ? [facility] : []
	);
	const years = new Map<number, number>();
	for (const facility of facilities) {
		const year = facility.yearBuilt?.[0]?.value;
		if (year !== undefined) years.set(year, (years.get(year) ?? 0) + 1);
	}
	return {
		total: facilities.length,
		dated: [...years.values()].reduce((sum, value) => sum + value, 0),
		years: [...years].toSorted(([a], [b]) => b - a).map(([year, count]) => ({ year, count }))
	};
}
