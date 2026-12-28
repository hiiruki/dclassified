import raw from '#lib/styles/tokens.css?raw';

const NAMES = [
	'ground',
	'panel',
	'text',
	'muted',
	'line',
	'signal',
	'road-minor',
	'mass',
	'lock',
	'site',
	'notice',
	'fault',
	'water'
] as const;

type ColorName = (typeof NAMES)[number];

/** The color tokens of `tokens.css`, for code that cannot use CSS custom properties. */
export const colors = Object.fromEntries(
	NAMES.map((name) => {
		const value = raw.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6});`, 'i'))?.[1];
		if (!value) throw new Error(`Color token --${name} is missing in tokens.css`);
		return [name, value];
	})
) as Record<ColorName, string>;
