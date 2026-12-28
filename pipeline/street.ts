import type { Facility } from '../src/lib/data/schema.ts';
import { includesWords, words } from './identity.ts';

export interface Street {
	name: string;
	/** One element can cover several: `11;15`, `34-42`. */
	numbers: string[];
}

const SHORT: Record<string, string> = {
	...{ av: 'avenue', ave: 'avenue', blvd: 'boulevard', bd: 'boulevard', cir: 'circle' },
	...{ cres: 'crescent', ct: 'court', dr: 'drive', hwy: 'highway', ln: 'lane', pkwy: 'parkway' },
	...{ pl: 'place', plz: 'plaza', rd: 'road', sq: 'square', st: 'street', ter: 'terrace' },
	...{ str: 'strasse', n: 'north', e: 'east', s: 'south', w: 'west' },
	...{ ne: 'northeast', nw: 'northwest', se: 'southeast', sw: 'southwest' }
};

/** Applied to both sides, so a wrong expansion of `St` in `St Andrews Road` does no harm. */
function normalize(text: string): string {
	return words(text.replaceAll('ß', 'ss'))
		.map((word) => SHORT[word] ?? word.replace(/(?<=\p{L}{3})str$/u, 'strasse'))
		.join(' ');
}

export function streetOf(name: string | null, houseNumber: string | null): Street | null {
	const numbers = (houseNumber ?? '').split(/[;,/&]|(?<=\d\p{L}?)\s*[-–]\s*(?=\d)/u).map(normalize);
	const known = numbers.filter((number) => /\d/.test(number));
	return name && known.length > 0 ? { name: normalize(name), numbers: known } : null;
}

/** Whether a written address has the street next to one of the house numbers, in either order. */
export function isAtAddress(address: Facility['address'], street: Street | null): boolean {
	if (!street) return false;
	return address.some(({ value }) => {
		const text = normalize(value);
		return street.numbers.some(
			(number) =>
				includesWords(text, `${number} ${street.name}`) ||
				includesWords(text, `${street.name} ${number}`)
		);
	});
}
