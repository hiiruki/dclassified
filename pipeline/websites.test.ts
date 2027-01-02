import { expect, test } from 'vitest';
import type { Facility } from '../src/lib/data/schema.ts';
import { attachOperatorWebsites } from './websites.ts';

const site = (operator: string, website = ''): Facility =>
	({
		operator: [{ value: operator, source: 'https://example.org/', accessed: '2027-01-02' }],
		country: 'US',
		website: website
			? [{ value: website, source: 'https://example.org/', accessed: '2027-01-02' }]
			: []
	}) as Facility;

const data = {
	checked: '2027-01-02',
	entries: [
		{
			operator: 'CloudHQ',
			website: 'https://cloudhq.com/',
			source: 'https://cloudhq.com/',
			accessed: '2027-01-01'
		}
	]
};

test('an operator website fills only sites without one', () => {
	const empty = site('CloudHQ');
	const own = site('CloudHQ', 'https://facility.example/');
	expect(attachOperatorWebsites([empty, own], data)).toBe(1);
	expect(empty.website[0]).toEqual({
		value: 'https://cloudhq.com/',
		source: 'https://cloudhq.com/',
		accessed: '2027-01-01'
	});
	expect(own.website[0]?.value).toBe('https://facility.example/');
});

test('an operator website does not cross to another operator', () => {
	const other = site('CloudHQ Two');
	expect(attachOperatorWebsites([other], data)).toBe(0);
	expect(other.website).toEqual([]);
});

test('a country entry only fills sites in that country', () => {
	const gb = site('CloudHQ');
	const us = site('CloudHQ');
	gb.country = 'GB';
	us.country = 'US';
	expect(
		attachOperatorWebsites([gb, us], {
			checked: '2027-01-02',
			entries: [
				{
					operator: 'CloudHQ',
					country: 'GB',
					website: 'https://cloudhq.co.uk/',
					source: 'https://cloudhq.co.uk/',
					accessed: '2027-01-01'
				}
			]
		})
	).toBe(1);
	expect(gb.website[0]?.value).toBe('https://cloudhq.co.uk/');
	expect(us.website).toEqual([]);
});

test('a lost operator website is not used', () => {
	const empty = site('CloudHQ');
	expect(
		attachOperatorWebsites([empty], {
			checked: '2027-01-02',
			entries: [
				{
					operator: 'CloudHQ',
					website: 'https://example.com/',
					source: 'https://example.com/',
					accessed: '2027-01-01'
				}
			]
		})
	).toBe(0);
});
