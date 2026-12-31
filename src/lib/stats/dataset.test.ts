import { expect, test } from 'vitest';
import type { Meta, Quality, SiteIndex, SiteProfile } from '../data/schema.ts';
import { summarizeDataset } from './dataset.ts';

const meta: Meta = {
	generated: '2026-01-01',
	total: 4,
	operators: 2,
	countries: 2,
	precision: { building: 1, address: 1, city: 2, country: 0 },
	status: { operating: 2, construction: 1, planned: 1 }
};

const quality: Quality = {
	generated: '2026-01-01',
	total: 4,
	fields: { capacityMw: 2, yearBuilt: 3, pue: 2, photos: 1 },
	sources: {},
	reviews: 0
};

const index: SiteIndex = {
	generated: '2026-01-01',
	operators: ['Acme', 'Beta'],
	countries: ['US', 'DE'],
	cities: ['Ashburn', 'Berlin'],
	sites: [
		[1, 'Alpha', 0, 0, 0, 0, -77.4, 39, 0],
		[2, 'Beta', 0, 0, 0, 1, -77.4, 39, 0],
		[3, 'Gamma', 1, 1, 2, 2, 13.4, 52.5, 1],
		[4, null, -1, 0, 1, 2, -77.4, 39, 0]
	],
	retired: []
};

const profile: SiteProfile = [
	[1, 100, 1.2, 2010, 'Tier III', 2],
	[2, 20, 1.5, 2020, null, 1],
	[3, null, null, 2015, null, null],
	[4, null, null, null, null, null]
];

test('dataset statistics count published facts and keep missing values apart', () => {
	const stats = summarizeDataset({
		meta,
		quality,
		index,
		profile,
		slugs: new Map([[1, 'alpha-1']])
	});

	expect(stats).toMatchObject({
		generated: '2026-01-01',
		total: 4,
		operators: 2,
		countries: 2,
		buildingOutlines: 1
	});
	expect(stats.coverage.find((row) => row.key === 'capacityMw')).toMatchObject({
		value: 2,
		share: 0.5
	});
	expect(stats.coverage.find((row) => row.key === 'photos')).toMatchObject({
		value: 1,
		share: 0.25
	});
	expect(stats.precision.map((row) => [row.key, row.value])).toEqual([
		['building', 1],
		['address', 1],
		['city', 2],
		['country', 0]
	]);
	expect(stats.status.map((row) => [row.key, row.value])).toEqual([
		['operating', 2],
		['construction', 1],
		['planned', 1]
	]);
	expect(stats.capacity).toMatchObject({
		known: 2,
		totalMw: 120,
		medianMw: 60,
		maxMw: 100
	});
	expect(stats.capacity.byStatus).toEqual([
		{ key: 'operating', label: 'Operating', sites: 2, totalMw: 120, share: 1 },
		{ key: 'construction', label: 'Under construction', sites: 0, totalMw: 0, share: 0 },
		{ key: 'planned', label: 'Planned', sites: 0, totalMw: 0, share: 0 }
	]);
	expect(stats.capacity.buckets.map((row) => [row.label, row.value])).toEqual([
		['Under 1 MW', 0],
		['1 to under 10 MW', 0],
		['10 to under 50 MW', 1],
		['50 MW or more', 1]
	]);
	expect(stats.pue).toMatchObject({ known: 2, median: 1.35, p90: 1.5 });
	expect(stats.years).toMatchObject({ known: 3, median: 2015 });
	expect(stats.topCountries.map((row) => [row.code, row.sites])).toEqual([
		['US', 3],
		['DE', 1]
	]);
	expect(stats.topOperators[0]).toMatchObject({ name: 'Acme', sites: 2, linkable: true });
	expect(stats.topCapacityCountries).toEqual([
		{
			code: 'US',
			slug: 'us',
			name: 'United States',
			capacityMw: 120,
			sites: 2,
			share: 1
		}
	]);
	expect(stats.topSites.map((row) => [row.id, row.slug, row.status, row.capacityMw])).toEqual([
		[1, 'alpha-1', 'operating', 100],
		[2, null, 'operating', 20]
	]);
});

test('dataset statistics stay empty without published facts', () => {
	const stats = summarizeDataset({
		meta: {
			...meta,
			total: 1,
			operators: 0,
			countries: 1,
			precision: { building: 0, address: 0, city: 0, country: 1 },
			status: { operating: 0, construction: 0, planned: 1 }
		},
		quality: { ...quality, total: 1, fields: {} },
		index: {
			...index,
			operators: [],
			countries: ['DE'],
			cities: [],
			sites: [[9, null, -1, 0, 2, 3, 13.4, 52.5, -1]]
		},
		profile: [[9, null, null, null, null, null]]
	});

	expect(stats.capacity).toMatchObject({ known: 0, totalMw: 0, medianMw: null, maxMw: null });
	expect(stats.capacity.byStatus.every((row) => row.sites === 0 && row.totalMw === 0)).toBe(true);
	expect(stats.pue).toMatchObject({ known: 0, median: null, p90: null });
	expect(stats.years).toMatchObject({ known: 0, median: null });
	expect(stats.topOperators).toEqual([]);
	expect(stats.topCapacityCountries).toEqual([]);
	expect(stats.topSites).toEqual([]);
	expect(stats.topCountries.map((row) => row.share)).toEqual([1]);
});
