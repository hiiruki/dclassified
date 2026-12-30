import type { PageLoad } from './$types';

/** One static page, no script. */
export const csr = false;

const country = async () => import('#lib/facility/country.ts');

export const load: PageLoad = async () => {
	if (import.meta.env.SSR) {
		const { countryList, countryPages } = await country();
		return { countries: countryList(await countryPages()) };
	}
	return { countries: [] };
};
