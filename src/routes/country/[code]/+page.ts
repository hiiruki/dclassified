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
		if (page) {
			const { cityKey, cityPages } = await import('#lib/facility/city.ts');
			const cities = new Map(
				[...(await cityPages()).values()].map((city) => [cityKey(city.country, city.name), city])
			);
			const citySlugs = Object.fromEntries(
				page.topCities.flatMap(([name]) => {
					const city = cities.get(cityKey(page.code, name));
					return city ? [[name, city.slug]] : [];
				})
			);
			return { page, citySlugs };
		}
	}
	error(404);
};
