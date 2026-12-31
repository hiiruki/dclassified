// Data Center Map lifecycle stages and unit formatting shared by the crawl scripts.

// -2 = Uncertain, -3 = Canceled, 4 = Decommissioned. They have no status in our schema.
const STAGE_STATUS = new Map([
	[-3, null],
	[-2, null],
	[0, 'planned'],
	[1, 'construction'],
	[2, 'operating'],
	[4, null]
]);

/** Undefined when the stage is missing, null when the listing is no longer active. */
export function dcmStatus(stage) {
	const key = Number(stage);
	return STAGE_STATUS.has(key) ? STAGE_STATUS.get(key) : undefined;
}

const UNITS = { imperial: 'sq ft', metric: 'm²' };

/** Area as the profile page shows it in the profile's own units. */
export function dcmArea(value, units) {
	if (value === null || value === undefined || value === '') return undefined;
	const n = Number(String(value).replace(/,/g, ''));
	const suffix = UNITS[units];
	if (!Number.isFinite(n) || n <= 0 || !suffix) return undefined;
	return `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(n)} ${suffix}`;
}

export const dcmLotSize = (dc) => dcmArea(dc?.meta_building?.area_plot, dc?.metaunits);
