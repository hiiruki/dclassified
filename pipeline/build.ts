import {
	type CuratedFile,
	type DirectoryFacts,
	type DirectoryFile,
	type Facility,
	FacilitySchema,
	type IdMap,
	type LocationCheckFile,
	type OperatorDetails,
	type OperatorWebsites,
	type SiteFacts,
	type Withheld
} from '../src/lib/data/schema.ts';
import type { LocateCountry } from './country.ts';
import { readCurated } from './curated.ts';
import { dedupe } from './dedupe.ts';
import { readDirectory } from './directories.ts';
import { enrich, nameOperators, type WikidataItem } from './enrich.ts';
import { assignIds, keepRemoved } from './ids.ts';
import { normalize, type OsmElement } from './normalize.ts';
import {
	cleanFactClaims,
	dropImpossible,
	preferOwnCapacity,
	repairClaims,
	unifyCities
} from './clean.ts';
import { attachLocationChecks, outvotePositions } from './location.ts';
import { attachOperatorWebsites } from './websites.ts';
import { attachOperatorDetails, attachSiteFacts } from './operator-details.ts';
import { DraftSchema, validate } from './validate.ts';
import { withhold } from './withheld.ts';

export interface Sources {
	osm: { fetched: string; data: OsmElement[] };
	wikidata: { fetched: string; data: Record<string, WikidataItem> };
	/** File name without `.json` to content. */
	curated: Map<string, CuratedFile>;
	/** File name without `.json` to content: one file per commercial directory. */
	directories?: Map<string, DirectoryFile>;
	directoryFacts?: DirectoryFacts;
	siteFacts?: SiteFacts;
	operatorPages?: OperatorDetails;
	operatorDatasheets?: OperatorDetails;
	operatorWebsites?: OperatorWebsites;
	locationChecks?: LocationCheckFile | null;
	withheld: Withheld;
	locate: LocateCountry;
}

export interface Previous {
	ids: IdMap;
	details: Map<number, Facility>;
}

/** Every stage between fetch and export. Dates come from the sources, never from the clock. */
export function build(
	{
		osm,
		wikidata,
		curated,
		directories = new Map(),
		directoryFacts = [],
		siteFacts = [],
		operatorPages = [],
		operatorDatasheets = [],
		operatorWebsites,
		locationChecks = null,
		withheld,
		locate
	}: Sources,
	previous: Previous
) {
	const { records, skipped, qids } = normalize(osm.data, osm.fetched, locate);
	for (const [name, file] of curated) records.push(...readCurated(name, file, qids));
	const factsOf = Map.groupBy(directoryFacts, ({ ref }) => ref);
	const listings = [...directories].flatMap(([name, file]) => readDirectory(name, file, factsOf));
	records.push(...listings);
	validate(
		DraftSchema,
		records.map(({ draft }) => draft)
	);

	const deduped = dedupe(
		nameOperators(records, wikidata.data),
		new Set(withheld.map(({ ref }) => ref))
	);
	const bareRefs = new Set(
		records.filter((record) => record.bare).map((record) => record.draft.refs[0] as string)
	);
	const bareSites = deduped.sites.filter((site) => site.refs.every((ref) => bareRefs.has(ref)));
	const keptSites = deduped.sites.filter((site) => !site.refs.every((ref) => bareRefs.has(ref)));
	const keptRefs = new Set(keptSites.flatMap((site) => site.refs));
	const { matched, merged, campuses } = deduped;
	const open = withhold(
		withheld,
		{
			sites: keptSites,
			reviews: deduped.reviews.filter(({ a, b }) => keptRefs.has(a) && keptRefs.has(b))
		},
		previous.ids
	);
	const enriched = enrich(open.sites, wikidata.data, wikidata.fetched);
	const { facilities, ids, gone } = assignIds(enriched, open.ids, osm.fetched);
	const websitesFilled = attachOperatorWebsites(facilities, operatorWebsites);
	const left = gone.filter(({ id }) => !open.heldIds.has(id));
	const all = [...facilities, ...keepRemoved(left, previous)].sort((a, b) => a.id - b.id);
	const filledFacts = attachSiteFacts(facilities, siteFacts);
	const filledPages = attachOperatorDetails(facilities, operatorPages);
	const filledSheets = attachOperatorDetails(facilities, operatorDatasheets);
	const filled = filledPages + filledSheets;
	repairClaims(all);
	// After the repair: the checks were made with the published text of an address.
	const outvoted = outvotePositions(facilities, listings, locationChecks);
	const locationCorrected = attachLocationChecks(facilities, locationChecks);
	dropImpossible(facilities, Number(osm.fetched.slice(0, 4)));
	unifyCities(facilities);
	preferOwnCapacity(facilities);
	const cleaned = cleanFactClaims(facilities);
	validate(FacilitySchema, all);

	const present = new Set([
		...records.flatMap(({ draft }) => draft.refs),
		...skipped.map(({ ref }) => ref)
	]);
	const earlier = new Set(previous.ids.flatMap(({ refs }) => refs));
	const whyHeld = (ref: string) => {
		if (present.has(ref)) return 'withheld on request';
		// A redrawn building is a new element, and nothing ties it to the withheld one.
		return earlier.has(ref)
			? 'withheld on request, no longer in its source: look for a new element at the same place'
			: 'withheld on request, but found nowhere';
	};
	const bareSkipped = bareSites.flatMap(({ refs }) =>
		refs.map((ref) => ({
			ref,
			reason: 'point with no building, operator, address or website'
		}))
	);
	const skippedOrHeld = [
		...skipped.filter(({ ref }) => !open.refs.includes(ref)),
		...bareSkipped.filter(({ ref }) => !open.refs.includes(ref)),
		...open.refs.map((ref) => ({ ref, reason: whyHeld(ref) })),
		...open.twins.map(({ ref, twin }) => ({
			ref,
			reason: `withheld on request, but \`${twin}\` may be the same site and stays published`
		}))
	];
	return {
		active: facilities,
		all,
		ids,
		reviews: open.reviews,
		matched,
		merged,
		websitesFilled,
		filledFacts,
		filled,
		cleaned,
		locationCorrected,
		outvoted,
		campuses,
		skipped: skippedOrHeld
	};
}
