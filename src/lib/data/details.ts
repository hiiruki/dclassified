import type { Facility } from './schema.ts';

const countries = new Map<string, Promise<Facility[]>>();

/**
 * The full record of one site.
 * @param folder the published `data/details/`, ending in `/`
 */
export async function loadFacility(
	{ id, country }: { id: number; country: string },
	folder: string
): Promise<Facility> {
	let records = countries.get(country);
	if (!records) {
		records = fetch(`${folder}${country}.json`).then((response) => {
			if (!response.ok) throw new Error(`Records of ${country}: HTTP ${response.status}`);
			return response.json();
		});
		countries.set(country, records);
		// A failed download is tried again the next time.
		records.catch(() => countries.delete(country));
	}
	const facility = (await records).find((record) => record.id === id);
	if (!facility) throw new Error(`No record of site ${id} in ${country}`);
	return facility;
}
