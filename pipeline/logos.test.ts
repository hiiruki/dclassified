import { expect, test } from 'vitest';
import type { LogoFile } from '../src/lib/data/schema.ts';
import { matchLogos } from './logos.ts';

const file: LogoFile = {
	source: 'https://www.datacenters.com/providers',
	accessed: '2026-12-29',
	entries: [
		{
			key: 'equinix',
			name: 'Equinix, Inc.',
			page: 'https://www.datacenters.com/providers/equinix',
			logo: 'https://example.com/equinix.png',
			path: '/logos/datacenters/equinix.png'
		},
		{
			key: 'digital-realty',
			name: 'Digital Realty',
			page: 'https://www.datacenters.com/providers/digital-realty',
			logo: 'https://example.com/dr.png',
			path: '/logos/datacenters/digital-realty.png'
		},
		{
			key: 'ntt-global-data-centers',
			name: 'NTT Global Data Centers',
			page: 'https://www.datacenters.com/providers/ntt-global-data-centers',
			logo: 'https://example.com/ntt.png',
			path: '/logos/datacenters/ntt-global-data-centers.png'
		},
		{
			key: 'the-internet-centre',
			name: 'The Internet Centre',
			page: 'https://www.datacenters.com/providers/the-internet-centre',
			logo: 'https://example.com/tic.png',
			path: '/logos/datacenters/the-internet-centre.png'
		}
	]
};

test('a logo follows the brand words and ignores legal forms', () => {
	const logos = matchLogos(
		['Equinix', 'Digital Realty Trust', 'NTT Global Data Centers', 'Equinix Data Centers, Ltd.'],
		file
	);
	expect(logos.Equinix?.path).toBe('/logos/datacenters/equinix.png');
	expect(logos['Digital Realty Trust']?.path).toBe('/logos/datacenters/digital-realty.png');
	expect(logos['NTT Global Data Centers']?.path).toBe(
		'/logos/datacenters/ntt-global-data-centers.png'
	);
	expect(logos['Equinix Data Centers, Ltd.']?.path).toBe('/logos/datacenters/equinix.png');
});

test('a common word in two unrelated names does not share a logo', () => {
	const logos = matchLogos(['1 Telecom Servicos de Internet LTDA', 'Apollo Holdings'], file);
	expect(logos['1 Telecom Servicos de Internet LTDA']).toBeUndefined();
	expect(logos['Apollo Holdings']).toBeUndefined();
});

test('the logo credits the provider page and nothing is matched without a file', () => {
	expect(matchLogos(['Equinix'], file).Equinix?.source).toBe(
		'https://www.datacenters.com/providers/equinix'
	);
	expect(matchLogos(['Equinix'], null)).toEqual({});
});

const brands: LogoFile = {
	source: 'https://www.datacenters.com/providers',
	accessed: '2026-12-31',
	entries: [
		{
			key: 'amazon-aws',
			name: 'Amazon AWS',
			page: 'https://www.datacenters.com/providers/amazon-aws',
			logo: 'https://example.com/aws.png',
			path: '/logos/operators/amazon-aws.webp'
		},
		{
			key: 'qts-data-centers',
			name: 'QTS Data Centers',
			page: 'https://www.datacenters.com/providers/qts-data-centers',
			logo: 'https://example.com/qts.png',
			path: '/logos/operators/qts-data-centers.webp'
		},
		{
			key: 'ovh-cloud',
			name: 'OVH Cloud',
			page: 'https://www.datacenters.com/providers/ovh-cloud',
			logo: 'https://example.com/ovh.png',
			path: '/logos/operators/ovh-cloud.webp'
		},
		{
			key: 'noovle',
			name: 'Noovle',
			page: 'https://www.datacenters.com/providers/noovle',
			logo: 'https://example.com/noovle.png',
			path: '/logos/operators/noovle.webp'
		}
	]
};

test('brand aliases, spellings without spaces and dotted legal forms find the same logo', () => {
	const logos = matchLogos(
		['Amazon Web Services', 'Quality Technology Services', 'OVHcloud', 'Noovle S.p.A.'],
		brands
	);
	expect(logos['Amazon Web Services']?.path).toBe('/logos/operators/amazon-aws.webp');
	expect(logos['Quality Technology Services']?.path).toBe('/logos/operators/qts-data-centers.webp');
	expect(logos.OVHcloud?.path).toBe('/logos/operators/ovh-cloud.webp');
	expect(logos['Noovle S.p.A.']?.path).toBe('/logos/operators/noovle.webp');
});
