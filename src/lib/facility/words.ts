import { countryName } from '#lib/data/labels.ts';
import type { Facility, Status } from '#lib/data/schema.ts';
import { count } from '#lib/hud/count.ts';

/** Country names that need an article in a sentence. */
const WITH_ARTICLE = new Set(
	'AE BS CC CD CF CK DO FK FO GB GM GS IM IO KM KY MH MP MV NL PH PS SB SC TC TF UM US VA VG VI'.split(
		' '
	)
);

export function inCountry(code: string): string {
	return `${WITH_ARTICLE.has(code) ? 'the ' : ''}${countryName(code)}`;
}

const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');

/** Adds city and country, unless the text already says so: "Equinix Singapore", "Hamina, Finland". */
function located(text: string, { city: [city], country }: Pick<Facility, 'city' | 'country'>) {
	const nation = countryName(country);
	const inside = city && new RegExp(`(?<!\\p{L})${literal(city.value)}(?![\\p{L}\\d])`, 'iu');
	// Hong Kong is a city in "Hong Kong SAR China".
	const apart = inside && !inside.test(text) && !nation.startsWith(city.value);
	const near = apart ? `${text}, ${city.value}` : text;
	// Not "Mexico City": only a part of its own names the country.
	const said = new RegExp(`(^|[,(\\s])${literal(nation)}($|[,)])`, 'iu').test(near);
	return said ? near : `${near}, ${nation}`;
}

function place(site: Pick<Facility, 'city' | 'country'>): string {
	const city = site.city[0]?.value;
	return city && !countryName(site.country).startsWith(city)
		? located(city, site)
		: inCountry(site.country);
}

const noun = ({ kind }: Pick<Facility, 'kind'>) =>
	kind === 'region' ? 'cloud region' : 'data center';

/** The name on record, else words that are true and as distinct as the record allows. */
export function heading(facility: Facility): string {
	const { name, operator, address } = facility;
	if (name[0]) return name[0].value;
	const of = operator[0] ? ` of ${operator[0].value}` : '';
	const where = address[0] ? `at ${located(address[0].value, facility)}` : `in ${place(facility)}`;
	return `Unnamed ${noun(facility)}${of} ${where}`;
}

/** The heading with the place. Two sites can still share it. */
export const title = (facility: Facility): string =>
	facility.name[0] ? located(heading(facility), facility) : heading(facility);

/** "Equinix, Inc." already ends in a period. */
const sentence = (text: string) => (text.endsWith('.') ? text : `${text}.`);

const STATUS_NOUN: Record<Status, (noun: string) => string> = {
	operating: (noun) => `a ${noun}`,
	construction: (noun) => `a ${noun} under construction`,
	planned: (noun) => `a planned ${noun}`
};

/** What the site is, and what the sources leave out. `named` for a text that stands alone. */
export function whatItIs(facility: Facility, named = false): string {
	const { kind, removed, operator, name, capacityMw } = facility;
	const status = facility.status[0]?.value ?? 'operating';
	const run = operator[0]?.value;
	const what = STATUS_NOUN[status](noun(facility));
	const by =
		run && (status === 'operating' ? `, operated by ${run}` : `, with ${run} as its operator`);
	const subject = (named && name[0]?.value) || 'This';
	const verb = removed ? 'was listed as' : 'is';
	const sentences = [sentence(`${subject} ${verb} ${what} in ${place(facility)}${by ?? ''}`)];
	if (kind === 'region') sentences.push('A cloud region is not one data center.');
	if (!name[0] && !run) sentences.push('The sources give neither its name nor its operator.');
	else if (!name[0]) sentences.push('The sources do not give its name.');
	else if (!run) sentences.push('The sources do not name its operator.');
	if (capacityMw[0]) {
		sentences.push(`Its capacity is published as ${count(capacityMw[0].value)} MW.`);
	}
	return sentences.join(' ');
}

/** How exactly the place is known. */
export function whereItIs({
	kind,
	address,
	location,
	refs
}: Pick<Facility, 'kind' | 'address' | 'location' | 'refs'>): string {
	switch (location.precision) {
		case 'building':
			return 'The location is exact: the outline of the building is on public record.';
		case 'address':
			return 'The exact site is on public record, the outline of its building is not.';
		case 'city':
			if (refs.some((ref) => ref.startsWith('osm:'))) {
				return 'The location is approximate: whoever mapped it noted that it is a guess. The exact building is not known.';
			}
			// Some operators do name the buildings of a region.
			if (kind === 'region') {
				return 'Its buildings are not on record here. The map marks the center of the city or area.';
			}
			// The other cities are what an operator publishes.
			return address[0]
				? 'The address is published, but its position is not on record. The map marks the center of the city or area.'
				: 'Only the city or area is published, not the building. The map marks the center of that area.';
		case 'country':
			return 'No city is on record. The map marks the center of the country.';
	}
}
