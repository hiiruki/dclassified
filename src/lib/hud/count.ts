const format = new Intl.NumberFormat('en');

/** Fixed locale, so prerendered and hydrated text match. */
export const count = (value: number): string => format.format(value);

export const sitesText = (total: number): string =>
	`${count(total)} ${total === 1 ? 'site' : 'sites'}`;
