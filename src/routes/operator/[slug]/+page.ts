import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';

/** One file per operator with more than one site, and no script. */
export const csr = false;

const read = async () => (await import('#lib/facility/operator.ts')).operatorPages();

export const entries: EntryGenerator = async () =>
	import.meta.env.SSR ? Array.from((await read()).keys(), (slug) => ({ slug })) : [];

export const load: PageLoad = async ({ params }) => {
	if (import.meta.env.SSR) {
		const page = (await read()).get(params.slug);
		if (page) return { page };
	}
	error(404);
};
