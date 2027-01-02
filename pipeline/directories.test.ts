import { expect, test } from 'vitest';
import type { DirectoryFacts, DirectoryFile } from '../src/lib/data/schema.ts';
import { readDirectory } from './directories.ts';

const file: DirectoryFile = {
	source: 'https://datacentreinfo.com/datacentres/',
	accessed: '2026-12-29',
	entries: [
		{
			key: 'neutradc-surabaya',
			url: 'https://datacentreinfo.com/neutradc-surabaya/',
			name: 'NeutraDC Surabaya',
			operator: 'NeutraDC',
			address: 'Jl. Raya Bukit Bali B3 No. 2, Surabaya, East Java, Indonesia',
			city: 'Surabaya',
			country: 'ID',
			position: [112.678, -7.291],
			precision: 'address',
			positionSource: 'https://www.openstreetmap.org/way/1',
			status: 'operating',
			capacityMw: 3,
			tier: 'Tier IV',
			technicalSpace: '4,000m²',
			certifications: ['ISO 27001', 'PCI-DSS'],
			technical: ['2N power', 'CRAC units at N+1'],
			yearBuilt: 2008,
			description: 'A four-storey data centre in Surabaya.'
		}
	]
};

test('a quoted fact fills an empty field, and only while the listing still says it', () => {
	const ref = 'datacentreinfo:neutradc-surabaya';
	const quote = 'A four-storey data centre';
	const read = (facts: DirectoryFacts) =>
		readDirectory('datacentreinfo', file, new Map([[ref, facts]]))[0]?.draft;

	const filled = read([{ ref, quote, pue: 1.4, capacityMw: 9 }]);
	expect(filled?.pue).toEqual([
		{
			value: 1.4,
			source: 'https://datacentreinfo.com/neutradc-surabaya/',
			accessed: '2026-12-29'
		}
	]);
	expect(filled?.capacityMw[0]?.value).toBe(3);
	expect(read([{ ref, quote: 'A five-storey data centre', pue: 1.4 }])?.pue).toBeUndefined();
});

test('directory entries keep position quality, position source and their facts', () => {
	const [record] = readDirectory('datacentreinfo', file);
	expect(record?.draft.location).toEqual({
		position: [112.678, -7.291],
		precision: 'address',
		source: 'https://www.openstreetmap.org/way/1',
		accessed: '2026-12-29'
	});
	expect(record?.draft.capacityMw).toEqual([
		{ value: 3, source: 'https://datacentreinfo.com/neutradc-surabaya/', accessed: '2026-12-29' }
	]);
	expect(record?.draft.tier?.[0]?.value).toBe('Tier IV');
	expect(record?.draft.certifications?.[0]?.value).toEqual(['ISO 27001', 'PCI-DSS']);
	expect(record?.draft.technical?.[0]?.value).toEqual(['2N power', 'CRAC units at N+1']);
	expect(record?.draft.yearBuilt?.[0]?.value).toBe(2008);
});

test('placeholder operators are dropped and placeholder test listings are skipped', () => {
	const record = readDirectory('datacentreinfo', {
		...file,
		entries: [
			{
				...file.entries[0]!,
				key: 'unknown-operator',
				name: 'Real Site',
				operator: 'Unknown Company'
			},
			{
				...file.entries[0]!,
				key: 'suggested',
				name: 'Suggested Site',
				operator: 'Dummy Organisation to hold Suggested Entities'
			},
			{ ...file.entries[0]!, key: 'test-site', name: 'TEST Site 1A3', operator: 'Example' }
		]
	});
	expect(record.map(({ draft }) => draft.name?.[0]?.value)).toEqual([
		'Real Site',
		'Suggested Site'
	]);
	expect(record.map(({ draft }) => draft.operator)).toEqual([[], []]);
});

test('a listing without its own coordinates names the source it was placed by', () => {
	const [first] = file.entries;
	if (!first) throw new Error('fixture entry missing');
	const { positionSource: _positionSource, ...rest } = first;
	const [record] = readDirectory('datacentreinfo', {
		...file,
		entries: [{ ...rest, precision: 'city' }]
	});
	expect(record?.draft.location.precision).toBe('city');
	expect(record?.draft.location.source).toBe('https://datacentreinfo.com/neutradc-surabaya/');
});
