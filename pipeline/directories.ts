import type { DirectoryFile } from '../src/lib/data/schema.ts';
import { round } from './geo.ts';
import { operatorKeys } from './identity.ts';
import type { SourceRecord } from './normalize.ts';
import { photoPath } from './photos.ts';
import { type Street, streetOf } from './street.ts';

/** First line of an address as a street with its house number, when it plainly is one. */
function streetIn(address: string | undefined): Street | null {
	const first = address?.split(',')[0]?.trim();
	if (!first) return null;
	const numberFirst = /^(\d[\dA-Za-z/-]*)\s+(.+)$/.exec(first);
	if (numberFirst) return streetOf(numberFirst[2] ?? null, numberFirst[1] ?? null);
	const streetFirst = /^(.+?)\s+(\d[\dA-Za-z/-]*)$/.exec(first);
	return streetFirst ? streetOf(streetFirst[1] ?? null, streetFirst[2] ?? null) : null;
}

/** Turns a directory file into records. `name` is the file name without `.json`, the ref prefix. */
export function readDirectory(name: string, { accessed, entries }: DirectoryFile): SourceRecord[] {
	const keys = new Set(entries.map(({ key }) => key));
	if (keys.size !== entries.length) throw new Error(`data/directories/${name}.json repeats a key`);

	return entries.map((entry) => {
		const { url, name: label, operator, address, city, website, status = 'operating' } = entry;
		const claim = <T>(value: T | undefined) =>
			value === undefined ? [] : [{ value, source: url, accessed }];
		const photos = (entry.photos ?? [])
			.map((source) => photoPath(source, entry.key))
			.filter((path): path is string => path !== null);
		const extra = {
			...(entry.description === undefined ? {} : { description: claim(entry.description) }),
			...(entry.yearBuilt === undefined ? {} : { yearBuilt: claim(entry.yearBuilt) }),
			...(entry.pue === undefined ? {} : { pue: claim(entry.pue) }),
			...(entry.utility === undefined ? {} : { utility: claim(entry.utility) }),
			...(entry.lotSize === undefined ? {} : { lotSize: claim(entry.lotSize) }),
			...(entry.networks === undefined ? {} : { networks: claim(entry.networks) }),
			...(entry.carriers === undefined ? {} : { carriers: claim(entry.carriers) }),
			...(entry.ixs === undefined ? {} : { ixs: claim(entry.ixs) }),
			...(entry.tier === undefined ? {} : { tier: claim(entry.tier) }),
			...(entry.technicalSpace === undefined
				? {}
				: { technicalSpace: claim(entry.technicalSpace) }),
			...(entry.certifications === undefined
				? {}
				: { certifications: claim(entry.certifications) }),
			...(entry.connectivity === undefined ? {} : { connectivity: claim(entry.connectivity) }),
			...(entry.technical === undefined ? {} : { technical: claim(entry.technical) }),
			...(entry.sustainability === undefined
				? {}
				: { sustainability: claim(entry.sustainability) }),
			...(entry.conveniences === undefined ? {} : { conveniences: claim(entry.conveniences) }),
			...(entry.security === undefined ? {} : { security: claim(entry.security) }),
			...(entry.datasheet === undefined ? {} : { datasheet: claim(entry.datasheet) }),
			...(photos.length === 0
				? {}
				: { photos: photos.map((value) => ({ value, source: url, accessed })) })
		};
		return {
			draft: {
				kind: 'site',
				name: claim(label),
				operator: claim(operator),
				operatorQid: null,
				address: claim(address),
				city: claim(city),
				country: entry.country,
				status: claim(status),
				capacityMw: claim(entry.capacityMw),
				website: claim(website),
				...extra,
				location: {
					position: round(entry.position, 6),
					precision: entry.precision ?? 'address',
					source: entry.positionSource ?? url,
					accessed
				},
				footprint: null,
				refs: [`${name}:${entry.key}`],
				checked: accessed,
				removed: null
			},
			shape: null,
			isBuilding: false,
			labels: [label],
			operatorKeys: operatorKeys([operator ?? null], null),
			street: streetIn(address)
		};
	});
}
