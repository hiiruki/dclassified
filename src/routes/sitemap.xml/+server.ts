import { campusPages } from '#lib/facility/campus.ts';
import { cityPages } from '#lib/facility/city.ts';
import { countryPages } from '#lib/facility/country.ts';
import { facilityPages, isIndexed } from '#lib/facility/records.ts';
import { SITE_URL } from '$app/env/public';
import { resolve } from '$app/paths';

export const prerender = true;

export async function GET() {
	const sites = [...(await facilityPages()).values()].filter(isIndexed);
	const countries = [...(await countryPages()).values()];
	const campuses = [...(await campusPages()).values()];
	const cities = [...(await cityPages()).values()];
	const paths = [
		resolve('/'),
		resolve('/list'),
		resolve('/countries'),
		resolve('/stats'),
		resolve('/sources'),
		resolve('/dataset'),
		resolve('/new'),
		resolve('/compare'),
		resolve('/about'),
		...countries.map(({ slug }) => resolve('/country/[code]', { code: slug })),
		...cities.map(({ countrySlug, slug }) =>
			resolve('/city/[country]/[slug]', { country: countrySlug, slug })
		),
		...campuses.map(({ slug }) => resolve('/campus/[slug]', { slug })),
		...sites.map(({ slug }) => resolve('/dc/[slug]', { slug }))
	];
	// Slugs are plain ASCII, so nothing needs to be escaped.
	const urls = paths.map((path) => `<url><loc>${new URL(path, SITE_URL)}</loc></url>`);
	return new Response(
		`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`,
		{ headers: { 'content-type': 'application/xml' } }
	);
}
