import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { ChangeLogSchema } from '#lib/data/schema.ts';
import { SITE_URL } from '$app/env/public';
import { resolve } from '$app/paths';

export const prerender = true;

const escape = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function GET() {
	const text = await readFile('static/data/changes.json', 'utf8').catch(() => '[]');
	const changes = v.parse(ChangeLogSchema, JSON.parse(text)).toReversed().slice(0, 100);
	const generated = JSON.parse(await readFile('static/data/meta.json', 'utf8')).generated as string;
	const updated = `${changes[0]?.date ?? generated}T00:00:00Z`;
	const entries = changes.map((change) => {
		const what =
			change.kind === 'baseline'
				? 'Initial dataset'
				: `${change.kind === 'changed' ? 'Changed' : change.kind === 'added' ? 'Added' : 'Removed'}: ${change.name ?? `Site ${change.id ?? 'dataset'}`}`;
		const link = change.slug
			? new URL(resolve('/dc/[slug]', { slug: change.slug }), SITE_URL).href
			: new URL(resolve('/changes'), SITE_URL).href;
		const id = `${new URL(resolve('/changes'), SITE_URL).href}#${change.date}-${change.kind}-${change.id ?? 'dataset'}`;
		const summary =
			change.kind === 'baseline'
				? `${change.count ?? 0} active sites imported.`
				: change.fields?.length
					? `Fields changed: ${change.fields.join(', ')}.`
					: `Site ${change.kind}.`;
		return `	<entry>
		<id>${escape(id)}</id>
		<title>${escape(what)}</title>
		<link href="${escape(link)}"/>
		<updated>${change.date}T00:00:00Z</updated>
		<summary>${escape(summary)}</summary>
	</entry>`;
	});
	return new Response(
		`<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
	<title>DCLASSIFIED dataset changes</title>
	<subtitle>Sites added, removed and changed between dataset refreshes.</subtitle>
	<link href="${SITE_URL}/changes.xml" rel="self" type="application/atom+xml"/>
	<link href="${SITE_URL}/changes"/>
	<link href="${SITE_URL}/new"/>
	<id>${SITE_URL}/changes.xml</id>
	<updated>${updated}</updated>
	<author><name>DCLASSIFIED</name></author>
${entries.join('\n')}
</feed>
`,
		{ headers: { 'content-type': 'application/atom+xml; charset=utf-8' } }
	);
}
