import { expect, test } from 'vitest';
import type { Facility, LocationCheckFile } from '../src/lib/data/schema.ts';
import { attachLocationChecks, outvotePositions } from './location.ts';
import type { SourceRecord } from './normalize.ts';

const source = { source: 'https://www.datacentermap.com/x/', accessed: '2026-12-20' };
const corrected = {
	position: [4.7434, 52.27654] as [number, number],
	precision: 'address' as const,
	source: 'https://api-adresse.data.gouv.fr/search/?q=test',
	accessed: '2026-12-31'
};

function site(extra: Partial<Facility> = {}): Facility {
	return {
		address: [{ value: 'Teststraat 1, Amsterdam', ...source }],
		location: {
			position: [4.75, 52.28],
			precision: 'address',
			...source
		},
		...extra
	} as unknown as Facility;
}

function file(overrides: Partial<LocationCheckFile['entries'][number]> = {}): LocationCheckFile {
	return {
		generated: '2026-12-31',
		entries: [
			{
				id: 1,
				address: 'Teststraat 1, Amsterdam',
				position: [4.75, 52.28],
				precision: 'address',
				locationSource: source.source,
				verdict: 'corrected',
				checks: [],
				correction: corrected,
				...overrides
			}
		]
	};
}

test('a matching location check replaces the old directory position', () => {
	const facility = site({ id: 1 });
	expect(attachLocationChecks([facility], file())).toBe(1);
	expect(facility.location).toEqual(corrected);
});

test('a location check is skipped when the site moved after it was checked', () => {
	const facility = site({
		id: 1,
		location: {
			position: [4.76, 52.28],
			precision: 'address',
			...source
		}
	});
	expect(attachLocationChecks([facility], file())).toBe(0);
	expect(facility.location.position).toEqual([4.76, 52.28]);
});

test('a location check is skipped for another source or without a correction', () => {
	const facility = site({ id: 1 });
	const withoutCorrection = file({ correction: undefined });
	expect(attachLocationChecks([facility], withoutCorrection)).toBe(0);
	const otherSource = file({ locationSource: 'https://www.openstreetmap.org/node/1' });
	expect(attachLocationChecks([facility], otherSource)).toBe(0);
});

test('no location check file leaves the site untouched', () => {
	const facility = site({ id: 1 });
	expect(attachLocationChecks([facility], null)).toBe(0);
	expect(facility.location.position).toEqual([4.75, 52.28]);
});

test('two directories that agree outvote a third, but not a geocoder', () => {
	const at = (directory: string, lat: number) => {
		const location = {
			position: [4.75, lat],
			precision: 'address',
			source: `https://${directory}`
		};
		return { draft: { refs: [`${directory}:1`], location } } as unknown as SourceRecord;
	};
	const listings = [at('peeringdb', 52.28), at('datacentermap', 52.4), at('baxtel', 52.401)];
	const refs = listings.flatMap(({ draft }) => draft.refs);
	const outvoted = () => site({ id: 1, refs, location: listings[0]?.draft.location });

	const moved = outvoted();
	expect(outvotePositions([moved], listings, null)).toBe(1);
	expect(moved.location.position).toEqual([4.75, 52.4]);
	expect(outvotePositions([outvoted()], listings.slice(0, 2), null)).toBe(0);
	expect(outvotePositions([outvoted()], listings, file({ verdict: 'confirmed' }))).toBe(0);
});
