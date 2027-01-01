import { expect, test } from 'vitest';
import type { Facility, OperatorDetails } from '../src/lib/data/schema.ts';
import { attachOperatorDetails } from './operator-details.ts';

const source = { source: 'https://example.com/page', accessed: '2026-12-31' };

function site(website: string, extra: Partial<Facility> = {}): Facility {
	return {
		website: [{ value: website, ...source }],
		...extra
	} as unknown as Facility;
}

test('operator page facts fill only missing fields', () => {
	const facility = site('https://op.test/acc4', {
		capacityMw: [{ value: 34.5, ...source }]
	});
	const details: OperatorDetails = [
		{
			website: 'https://op.test/acc4',
			source: 'https://op.test/acc4',
			accessed: '2026-12-31',
			capacityMw: 99,
			pue: 1.4,
			certifications: ['ISO 27001'],
			security: []
		}
	];
	expect(attachOperatorDetails([facility], details)).toBe(1);
	expect(facility.capacityMw?.[0]?.value).toBe(34.5);
	expect(facility.pue?.[0]).toEqual({
		value: 1.4,
		source: 'https://op.test/acc4',
		accessed: '2026-12-31'
	});
	expect(facility.certifications?.[0]?.value).toEqual(['ISO 27001']);
	expect(facility.security).toBeUndefined();
});

test('operator page facts are skipped when the page URL is shared by two sites', () => {
	const a = site('https://op.test/campus');
	const b = site('https://op.test/campus');
	const details: OperatorDetails = [
		{
			website: 'https://op.test/campus',
			source: 'https://op.test/campus',
			accessed: '2026-12-31',
			pue: 1.3
		}
	];
	expect(attachOperatorDetails([a, b], details)).toBe(0);
	expect(a.pue).toBeUndefined();
	expect(b.pue).toBeUndefined();
});

test('an operator page value replaces a directory claim in front and keeps the old claim', () => {
	const facility = site('https://op.test/acc4', {
		capacityMw: [{ value: 99, source: 'https://www.datacentermap.com/x/', accessed: '2026-01-01' }]
	});
	const details: OperatorDetails = [
		{
			website: 'https://op.test/acc4',
			source: 'https://op.test/acc4',
			accessed: '2026-12-31',
			capacityMw: 34.5
		}
	];
	expect(attachOperatorDetails([facility], details)).toBe(1);
	expect(facility.capacityMw?.[0]).toEqual({
		value: 34.5,
		source: 'https://op.test/acc4',
		accessed: '2026-12-31'
	});
	expect(facility.capacityMw?.[1]?.value).toBe(99);
});

test('an operator page value does not replace a curated operator claim', () => {
	const facility = site('https://op.test/acc4', {
		capacityMw: [{ value: 40, source: 'https://op.test/acc4', accessed: '2026-06-01' }]
	});
	const details: OperatorDetails = [
		{
			website: 'https://op.test/acc4',
			source: 'https://op.test/acc4',
			accessed: '2026-12-31',
			capacityMw: 34.5
		}
	];
	expect(attachOperatorDetails([facility], details)).toBe(0);
	expect(facility.capacityMw?.[0]?.value).toBe(40);
});

test('several operator pages for one website merge their facts', () => {
	const facility = site('https://op.test/a');
	const details: OperatorDetails = [
		{ website: 'https://op.test/a', source: 'https://op.test/a', accessed: '2026-12-31', pue: 1.2 },
		{
			website: 'https://op.test/a',
			source: 'https://op.test/b',
			accessed: '2026-12-31',
			tier: 'Tier III'
		}
	];
	expect(attachOperatorDetails([facility], details)).toBe(1);
	expect(facility.pue?.[0]?.source).toBe('https://op.test/a');
	expect(facility.tier?.[0]?.source).toBe('https://op.test/b');
});
