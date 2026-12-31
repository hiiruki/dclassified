import { error } from '@sveltejs/kit';
import type { EntryGenerator, PageLoad } from './$types';

/** One file per city with active sites, and no script. */
export const csr = false;

const read = async () => (await import('#lib/facility/city.ts')).cityPages();

export const entries: EntryGenerator = async () =>
	import.meta.env.SSR
		? Array.from((await read()).values(), ({ countrySlug, slug }) => ({
				country: countrySlug,
				slug
			}))
		: [];

export const load: PageLoad = async ({ params }) => {
	if (import.meta.env.SSR) {
		const page = (await read()).get(`${params.country}/${params.slug}`);
		if (page) return { page };
	}
	error(404);
};
