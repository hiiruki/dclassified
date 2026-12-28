import type { Facility } from '#lib/data/schema.ts';

const OSM_REF = /^osm:(node|way|relation)\/(\d+)$/;

/** Where the mapped element can be changed. Null when no source is OpenStreetMap. */
export function osmEditUrl({ refs }: Pick<Facility, 'refs'>): string | null {
	for (const ref of refs) {
		const [, type, id] = OSM_REF.exec(ref) ?? [];
		if (type) return `https://www.openstreetmap.org/edit?${type}=${id}`;
	}
	return null;
}

/**
 * The correction form on GitHub, filled in as far as the page knows. The names of the parameters are
 * the field IDs of `.github/ISSUE_TEMPLATE/correction.yml`.
 */
export function correctionUrl(repo: string, title: string, page: string): string {
	const params = new URLSearchParams({
		template: 'correction.yml',
		title: `Correction: ${title}`,
		site: page
	});
	return `${repo}/issues/new?${params}`;
}
