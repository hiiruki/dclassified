import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';

/** One file per country with active sites, and no script. */
export const csr = false;

const read = async () => (await import('#lib/facility/country.ts')).countryPages();

export const entries: EntryGenerator = async () =>
	import.meta.env.SSR ? Array.from((await read()).values(), ({ slug }) => ({ code: slug })) : [];

export const load: PageLoad = async ({ params }) => {
	if (import.meta.env.SSR) {
		const page = (await read()).get(params.code.toUpperCase());
		if (page) return { page };
	}
	error(404);
};
