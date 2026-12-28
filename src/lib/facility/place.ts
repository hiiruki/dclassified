import { countryName } from '#lib/data/labels.ts';
import type { Facility } from '#lib/data/schema.ts';
import { coordinates, vagueness } from '#lib/record/facts.ts';

/** schema.org `Place` with what the page of the site says and nothing else. */
export function placeData(facility: Facility, url: string) {
	const { name, address, city, country, location } = facility;
	const { decimal } = coordinates(location.position, location.precision);
	const [latitude, longitude] = decimal.split(', ').map(Number);
	const nation = { '@type': 'Country', name: countryName(country) };
	return {
		'@context': 'https://schema.org',
		'@type': 'Place',
		name: name[0]?.value,
		url,
		// The point of a city or a country is not where the site is.
		geo: vagueness(location.precision)
			? undefined
			: { '@type': 'GeoCoordinates', latitude, longitude },
		// Sources write an address in one line, and schema.org takes it as text.
		address: address[0]?.value ?? {
			'@type': 'PostalAddress',
			addressLocality: city[0]?.value,
			addressCountry: country
		},
		// The value can be a county, which is an administrative area as well.
		containedInPlace: city[0]
			? { '@type': 'AdministrativeArea', name: city[0].value, containedInPlace: nation }
			: nation
	};
}
