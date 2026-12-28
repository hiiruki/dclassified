import * as v from 'valibot';
import { FacilitySchema } from '../src/lib/data/schema.ts';

export const DraftSchema = v.omit(FacilitySchema, ['id', 'slug']);

/** Checks every record before giving up, so one run shows all that is wrong. */
export function validate<T extends { refs: string[] }>(
	schema: v.GenericSchema<unknown, T>,
	records: T[]
): void {
	const problems = records.flatMap((record) => {
		const { issues } = v.safeParse(schema, record);
		return (issues ?? []).map(
			(issue) => `${record.refs[0]}: ${v.getDotPath(issue)}: ${issue.message}`
		);
	});
	if (problems.length > 0) {
		throw new Error(`${problems.length} invalid values:\n${problems.join('\n')}`);
	}
}
