import { readFile } from 'node:fs/promises';
import * as v from 'valibot';
import { type OperatorSummary, operatorSummaries } from '#lib/data/operator.ts';
import type { Facility } from '#lib/data/schema.ts';
import { type Logos, LogosSchema, SiteIndexSchema } from '#lib/data/schema.ts';
import { decodeSites } from '#lib/data/sites.ts';
import { imageSizes } from './image-sizes.ts';
import { facilityPages } from './records.ts';

export interface OperatorPage {
	slug: string;
	name: string;
	sites: Facility[];
	countries: [string, Facility[]][];
	capacityMw: number;
	capacitySites: number;
	years: [number, number][];
	logo: (Logos[string] & { width?: number; height?: number }) | null;
}

function plain(
	summary: OperatorSummary,
	logos: Logos,
	sizes: Record<string, [number, number]>
): OperatorPage {
	const baseLogo = logos[summary.name] ?? null;
	const logoSize = baseLogo ? sizes[baseLogo.path] : undefined;
	const logo =
		baseLogo && logoSize ? { ...baseLogo, width: logoSize[0], height: logoSize[1] } : baseLogo;
	return {
		...summary,
		countries: [...summary.countries].toSorted(([a], [b]) => a.localeCompare(b)),
		years: [...summary.years].toSorted(([a], [b]) => a - b),
		logo
	};
}

let pages: Promise<Map<string, OperatorPage>> | undefined;

/** Build time only, like the pages themselves. Operators with one site keep the site page. */
export function operatorPages(): Promise<Map<string, OperatorPage>> {
	pages ??= (async () => {
		const facilities = [...(await facilityPages()).values()]
			.filter(({ removed, facility }) => removed === null && facility !== null)
			.map(({ facility }) => facility as Facility);
		const logos = v.parse(
			LogosSchema,
			JSON.parse(await readFile('static/data/logos.json', 'utf8').catch(() => '{}'))
		);
		const index = v.parse(
			SiteIndexSchema,
			JSON.parse(await readFile('static/data/index.json', 'utf8'))
		);
		const displayed = new Map(
			decodeSites(index).flatMap(({ id, operator }) => (operator ? [[id, operator]] : []))
		);
		const summaries = operatorSummaries(facilities, displayed);
		const sizes = await imageSizes();
		return new Map([...summaries].map(([slug, summary]) => [slug, plain(summary, logos, sizes)]));
	})();
	return pages;
}
