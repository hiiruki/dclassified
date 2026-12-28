import { SITE_URL } from '$app/env/public';
import { resolve } from '$app/paths';

export const prerender = true;

export const GET = () =>
	new Response(`User-agent: *
Allow: /

Sitemap: ${new URL(resolve('/sitemap.xml'), SITE_URL)}
`);
