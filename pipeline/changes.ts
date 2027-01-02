import type { ChangeEntry, Facility, IdMap } from '../src/lib/data/schema.ts';

/** Claims that a reader sees as a fact, compared by value rather than by source date. */
const FIELDS = [
	'name',
	'operator',
	'status',
	'address',
	'city',
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'description',
	'security',
	'website',
	'location'
] as const;

type Field = (typeof FIELDS)[number];

const fieldValue = (facility: Facility, field: Field) => {
	if (field === 'location') {
		return {
			position: facility.location.position,
			precision: facility.location.precision
		};
	}
	if (field === 'name' || field === 'operator' || field === 'status') {
		return facility[field][0]?.value ?? null;
	}
	if (field === 'website') return facility.website[0]?.value ?? null;
	if (field === 'address' || field === 'city') return facility[field][0]?.value ?? null;
	if (field === 'security') return facility.security?.[0]?.value ?? [];
	return facility[field]?.[0]?.value ?? null;
};

/** Which displayed facts differ between two runs. */
export function changedFields(before: Facility, after: Facility): string[] {
	return FIELDS.filter(
		(field) =>
			JSON.stringify(fieldValue(before, field)) !== JSON.stringify(fieldValue(after, field))
	);
}

/** New, removed and changed sites since the previous dataset. */
export function detectChanges(
	previous: Map<number, Facility>,
	all: Facility[],
	date: string,
	ids: IdMap
): ChangeEntry[] {
	const slugs = new Map(ids.map(({ id, slug }) => [id, slug]));
	const current = new Map(all.map((facility) => [facility.id, facility]));
	const entries: ChangeEntry[] = [];
	for (const facility of all) {
		const before = previous.get(facility.id);
		const slug = slugs.get(facility.id);
		const name = facility.name[0]?.value ?? before?.name[0]?.value;
		if (facility.removed !== null) {
			if (before && before.removed === null) {
				entries.push({
					date,
					kind: 'removed',
					id: facility.id,
					...(slug && { slug }),
					...(name && { name })
				});
			}
			continue;
		}
		if (!before || before.removed !== null) {
			entries.push({
				date,
				kind: 'added',
				id: facility.id,
				...(slug && { slug }),
				...(name && { name })
			});
			continue;
		}
		const fields = changedFields(before, facility);
		if (fields.length > 0) {
			entries.push({
				date,
				kind: 'changed',
				id: facility.id,
				...(slug && { slug }),
				...(name && { name }),
				fields
			});
		}
	}
	for (const [id, before] of previous) {
		if (current.has(id) || before.removed !== null) continue;
		const slug = slugs.get(id);
		const name = before.name[0]?.value;
		entries.push({
			date,
			kind: 'removed',
			id,
			...(slug && { slug }),
			...(name && { name })
		});
	}
	return entries;
}

/** Keep every earlier run's entries, followed by this run's changes. */
export function recordChanges(
	stored: ChangeEntry[],
	detected: ChangeEntry[],
	baseline: ChangeEntry
): ChangeEntry[] {
	return [baseline, ...stored.filter((entry) => entry.kind !== 'baseline'), ...detected];
}

/** Date shown as the dataset's last change: today after a new difference, else the newest recorded date. */
export function datasetDate(
	changed: boolean,
	today: string,
	changes: ChangeEntry[],
	previous?: string
): string {
	if (changed) return today;
	let latest = previous ?? today;
	for (const entry of changes) if (entry.date > latest) latest = entry.date;
	return latest;
}
