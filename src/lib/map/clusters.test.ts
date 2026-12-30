import { expect, test } from 'vitest';
import type { Site } from '#lib/data/sites.ts';
import { summarizeCluster } from './clusters.ts';

const site = (id: number, rest: Partial<Site> = {}): Site => ({
	id,
	name: `Site ${id}`,
	operator: 'Equinix',
	city: null,
	country: 'US',
	status: 'operating',
	precision: 'building',
	position: [0, 0],
	...rest
});

test('a cluster summarises known capacity without counting unknown as zero', () => {
	const cluster = summarizeCluster(
		[
			site(1, { capacityMw: 12, operator: 'Equinix' }),
			site(2, { capacityMw: 4, operator: null, country: 'DE' }),
			site(3, { capacityMw: null, operator: 'Equinix' })
		],
		{ count: 3, capacityMw: 16, knownCapacity: 2 },
		[-77.5, 39],
		4
	);
	expect(cluster.count).toBe(3);
	expect(cluster.capacityMw).toBe(16);
	expect(cluster.knownCapacity).toBe(2);
	expect(cluster.operators).toEqual([
		{ name: 'Equinix', count: 2 },
		{ name: 'No operator on record', count: 1 }
	]);
	expect(cluster.countries).toEqual([
		{ name: 'United States', count: 2 },
		{ name: 'Germany', count: 1 }
	]);
	expect(cluster.topSites.map(({ id }) => id)).toEqual([1, 2, 3]);
	expect(cluster.siteIds).toEqual([1, 2, 3]);
	expect(cluster.center).toEqual([-77.5, 39]);
	expect(cluster.zoom).toBe(4);
});

test('cluster properties are the fallback when leaves cannot be read', () => {
	const cluster = summarizeCluster(
		[],
		{ count: 500, capacityMw: 1200, knownCapacity: 40 },
		[0, 0],
		2
	);
	expect(cluster).toMatchObject({
		count: 500,
		capacityMw: 1200,
		knownCapacity: 40,
		operators: [],
		countries: [],
		topSites: []
	});
});
