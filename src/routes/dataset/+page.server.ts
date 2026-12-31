import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { MetaSchema } from '#lib/data/schema.ts';

export const csr = false;

export async function load() {
	const meta = v.parse(MetaSchema, JSON.parse(await readFile('static/data/meta.json', 'utf8')));
	return { generated: meta.generated, total: meta.total };
}
