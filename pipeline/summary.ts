import type { Facility, IdMap, Meta } from '../src/lib/data/schema.ts';

const LIST_LIMIT = 50;

export interface Changes {
	added: Facility[];
	changed: { facility: Facility; fields: string[] }[];
	removed: Facility[];
}

const withoutDates = (value: unknown) =>
	JSON.stringify(value, (key, inner) =>
		key === 'accessed' || key === 'checked' ? undefined : inner
	);

export function diff(previous: Map<number, Facility>, current: Facility[]): Changes {
	const changes: Changes = { added: [], changed: [], removed: [] };
	for (const facility of current) {
		const before = previous.get(facility.id);
		const wasActive = before && before.removed === null;
		if (facility.removed !== null) {
			if (wasActive) changes.removed.push(facility);
		} else if (!wasActive) {
			changes.added.push(facility);
		} else {
			const keys = Object.keys(facility) as (keyof Facility)[];
			const fields = keys.filter(
				(key) => key !== 'checked' && withoutDates(before[key]) !== withoutDates(facility[key])
			);
			if (fields.length > 0) changes.changed.push({ facility, fields });
		}
	}
	return changes;
}

/** In a code span nobody gets mentioned and no markup from a source runs. */
function link({ id, name, operator, country, status }: Facility): string {
	const label = name[0]?.value ?? operator[0]?.value ?? 'unnamed';
	return `[\`${label.replaceAll('`', "'")}\`](${status[0]?.source}) ${country} #${id}`;
}

function section(title: string, items: string[]): string {
	const shown = items.slice(0, LIST_LIMIT).map((item) => `- ${item}`);
	if (items.length > LIST_LIMIT) shown.push(`- and ${items.length - LIST_LIMIT} more`);
	return [`### ${title}: ${items.length}`, ...shown].join('\n');
}

export function summarize(
	meta: Meta,
	before: Meta | null,
	{ added, changed, removed }: Changes,
	ids: IdMap,
	notes: string[]
): string {
	const table = (counts: Record<string, number>) =>
		Object.entries(counts)
			.map(([key, value]) => `| ${key} | ${value} |`)
			.join('\n');
	return `${[
		`## Data refresh ${meta.generated}`,
		`${meta.total} active sites${before ? ` (was ${before.total})` : ''}, ${meta.operators} operators, ${meta.countries} countries.`,
		`| Status | Sites |\n|---|---|\n${table(meta.status)}`,
		`| Precision | Sites |\n|---|---|\n${table(meta.precision)}`,
		section('Added', added.map(link)),
		section(
			'Changed',
			changed.map(({ facility, fields }) => `${link(facility)}: ${fields.join(', ')}`)
		),
		section(
			'Removed',
			removed.map((facility) => {
				const into = ids.find(({ id }) => id === facility.id)?.mergedInto;
				return into ? `${link(facility)}, now part of #${into}` : link(facility);
			})
		),
		section('Notes', notes)
	].join('\n\n')}\n`;
}
