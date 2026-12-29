import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { ChangeLogSchema } from '#lib/data/schema.ts';

export const csr = false;

export async function load() {
	const text = await readFile('static/data/changes.json', 'utf8').catch(() => '[]');
	const changes = v.parse(ChangeLogSchema, JSON.parse(text));
	return { changes: changes.toReversed() };
}
