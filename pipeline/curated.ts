import type { CuratedFile } from '../src/lib/data/schema.ts';
import { round } from './geo.ts';
import { nameWithoutLegalForm, operatorKeys } from './identity.ts';
import type { SourceRecord } from './normalize.ts';

/** Turns a curated file into records. `name` is the file name without `.json`. */
export function readCurated(
	name: string,
	{ operator, entries }: CuratedFile,
	qids: Map<string, string>
): SourceRecord[] {
	const keys = new Set(entries.map(({ key }) => key));
	if (keys.size !== entries.length) throw new Error(`data/curated/${name}.json repeats a key`);

	return entries.map((entry) => {
		const { source, accessed } = entry;
		const claims = <T>(value: T | undefined) =>
			value === undefined ? [] : [{ value, source, accessed }];
		return {
			draft: {
				kind: entry.kind,
				name: claims(entry.name),
				operator: claims(operator),
				operatorQid: null,
				address: claims(entry.address),
				city: claims(entry.city),
				// The operator names the country; a city's center can lie off the drawn coast.
				country: entry.country,
				status: claims(entry.status),
				capacityMw: claims(entry.capacityMw),
				...(entry.pue ? { pue: [entry.pue] } : {}),
				website: claims(entry.website),
				location: {
					position: round(entry.position, 6),
					precision: entry.precision,
					source: entry.positionSource,
					accessed
				},
				footprint: null,
				refs: [`curated:${name}/${entry.key}`],
				checked: accessed,
				removed: null
			},
			shape: null,
			isBuilding: false,
			...(entry.same ? { same: entry.same } : {}),
			labels: [entry.name],
			operatorKeys: operatorKeys([operator], qids.get(nameWithoutLegalForm(operator))),
			street: null
		};
	});
}

const OLD_DAYS = 180;

/** How many entries a person read too long ago. The refresh does not read operators' pages. */
export function countOld(files: Iterable<CuratedFile>, today: string): string {
	const entries = [...files].flatMap((file) => file.entries);
	const old = entries.filter(
		({ accessed }) => Date.parse(today) - Date.parse(accessed) > OLD_DAYS * 86_400_000
	);
	return `${old.length} of ${entries.length} curated entries were last read more than ${OLD_DAYS} days ago`;
}
