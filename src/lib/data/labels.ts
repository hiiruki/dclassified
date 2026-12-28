import type { Precision, Status } from './schema.ts';

const countries = new Intl.DisplayNames(['en'], { type: 'region' });

export const countryName = (code: string): string => countries.of(code) ?? code;

export const STATUS_LABEL: Record<Status, string> = {
	operating: 'Operating',
	construction: 'Under construction',
	planned: 'Planned'
};

/** One word each. A record says it in full. */
export const PRECISION_LABEL: Record<Precision, string> = {
	building: 'Building',
	address: 'Address',
	city: 'City',
	country: 'Country'
};
