import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';

/** One file per site: no script, and with a server `load` SvelteKit would write a second file. */
export const csr = false;

const read = async () => (await import('#lib/facility/records.ts')).facilityPages();

export const entries: EntryGenerator = async () =>
	import.meta.env.SSR ? Array.from((await read()).keys(), (slug) => ({ slug })) : [];

export const load: PageLoad = async ({ params }) => {
	// The condition keeps the reading of files out of the browser, where only a missing address leads.
	if (import.meta.env.SSR) {
		const page = (await read()).get(params.slug);
		if (page) {
			const { pageContext } = await import('#lib/facility/context.ts');
			return { page, context: await pageContext(page) };
		}
	}
	error(404);
};
