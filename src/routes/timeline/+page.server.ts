import { facilityPages } from '#lib/facility/records.ts';

export const csr = false;

export async function load() {
	const facilities = [...(await facilityPages()).values()].flatMap(({ removed, facility }) =>
		removed === null && facility ? [facility] : []
	);
	const exact = new Map<number, number>();
	for (const facility of facilities) {
		const year = facility.yearBuilt?.[0]?.value;
		if (year !== undefined) exact.set(year, (exact.get(year) ?? 0) + 1);
	}
	let running = 0;
	const years = [...exact]
		.toSorted(([a], [b]) => a - b)
		.map(([year, count]) => {
			running += count;
			return { year, count: running };
		})
		.toReversed();
	return {
		total: facilities.length,
		dated: running,
		years
	};
}
