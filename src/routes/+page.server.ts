import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { MetaSchema } from '#lib/data/schema.ts';

const read = async (file: string) => JSON.parse(await readFile(file, 'utf8'));

export async function load() {
	const { version }: { version: string } = await read('package.json');
	return { meta: v.parse(MetaSchema, await read('static/data/meta.json')), version };
}
