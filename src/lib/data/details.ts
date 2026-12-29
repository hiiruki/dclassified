import type { Facility } from './schema.ts';

const files = new Map<string, Promise<Facility[]>>();
let index: Promise<Record<string, string>> | undefined;

function loadIndex(folder: string): Promise<Record<string, string>> {
	index ??= fetch(new URL('../details-index.json', folder)).then((response) =>
		response.ok ? response.json() : {}
	);
	index.catch(() => {
		index = undefined;
	});
	return index;
}

/**
 * The full record of one site.
 * @param folder the published `data/details/`, ending in `/`
 */
export async function loadFacility(
	{ id, country }: { id: number; country: string },
	folder: string
): Promise<Facility> {
	const shard =
		(await loadIndex(folder).catch((): Record<string, string> => ({})))[String(id)] ??
		`${country}.json`;
	let records = files.get(shard);
	if (!records) {
		records = fetch(`${folder}${shard}`).then((response) => {
			if (!response.ok) throw new Error(`Records of ${country}: HTTP ${response.status}`);
			return response.json();
		});
		files.set(shard, records);
		// A failed download is tried again the next time.
		records.catch(() => files.delete(shard));
	}
	const facility = (await records).find((record) => record.id === id);
	if (!facility) throw new Error(`No record of site ${id} in ${country}`);
	return facility;
}
