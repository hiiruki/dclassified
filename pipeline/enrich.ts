import { distinct } from './dedupe.ts';
import { operatorKeys } from './identity.ts';
import { cleanText, cleanUrl, type Draft, type SourceRecord } from './normalize.ts';

export interface WikidataItem {
	label: string | null;
	/** Null when the item has none, or several without a preferred one. */
	website: string | null;
}

/**
 * Spells out an operator the source gives as a Wikidata item only. The claim stays the source's:
 * the item names the company but does not know the site.
 */
export function nameOperators(
	records: SourceRecord[],
	items: Record<string, WikidataItem>
): SourceRecord[] {
	return records.map((record) => {
		const { operator, operatorQid, location } = record.draft;
		const value = cleanText(items[operatorQid ?? '']?.label ?? undefined);
		if (operator.length > 0 || !value) return record;
		const { source, accessed } = location;
		return {
			...record,
			draft: { ...record.draft, operator: [{ value, source, accessed }] },
			operatorKeys: operatorKeys([value], operatorQid)
		};
	});
}

/** Adds what Wikidata says about the operator, always after what the site's own sources say. */
export function enrich(
	sites: Draft[],
	items: Record<string, WikidataItem>,
	accessed: string
): Draft[] {
	return sites.map((site) => {
		const item = site.operatorQid && items[site.operatorQid];
		if (!item) return site;
		const source = `https://www.wikidata.org/wiki/${site.operatorQid}`;
		const label = cleanText(item.label ?? undefined);
		const website = cleanUrl(item.website);
		return {
			...site,
			operator: distinct([
				...site.operator,
				...(label ? [{ value: label, source, accessed }] : [])
			]),
			website: distinct([
				...site.website,
				...(website ? [{ value: website, source, accessed }] : [])
			])
		};
	});
}
