import { afterEach, expect, test, vi } from 'vitest';
import type { CuratedFile, Facility } from '../src/lib/data/schema.ts';
import { build, type Previous, type Sources } from './build.ts';
import { countOld } from './curated.ts';
import {
	buildFiles,
	buildIndex,
	buildMeta,
	buildSearch,
	findDrop,
	sameButDates
} from './export.ts';
import { parseOverpass, readWebsite, request, retryAfterMs } from './fetch.ts';
import fixture from './fixtures/osm.json' with { type: 'json' };
import { slugify } from './ids.ts';
import type { OsmElement } from './normalize.ts';
import { diff, summarize } from './summary.ts';

vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const elements = fixture as unknown as OsmElement[];
const AMS6 = 'osm:node/2745067310';

function run(
	data: OsmElement[],
	previous: Previous,
	fetched = '2026-12-27',
	more: Partial<Sources> = {}
) {
	const sources: Sources = {
		osm: { fetched, data },
		wikidata: {
			fetched,
			data: { Q5275969: { label: 'Digital Realty Trust', website: 'https://example.com/' } }
		},
		curated: new Map(),
		withheld: [],
		locate: () => 'NL',
		...more
	};
	const result = build(sources, previous);
	const next: Previous = {
		ids: result.ids,
		details: new Map(result.all.map((site) => [site.id, site]))
	};
	const site = (ref: string) => result.all.find(({ refs }) => refs.includes(ref));
	return { ...result, next, site };
}

function exported(
	{ all, active, ids, reviews }: Pick<typeof first, 'all' | 'active' | 'ids' | 'reviews'>,
	day: string
) {
	const index = buildIndex(active, ids, day);
	return buildFiles(all, ids, reviews, index, buildSearch(active, index), buildMeta(active, day));
}

const nothing: Previous = { ids: [], details: new Map() };
const first = run(elements, nothing);

test('IDs count up from 1 and slugs carry them', () => {
	expect(first.ids.map(({ id }) => id)).toEqual(first.ids.map((_, i) => i + 1));
	expect(first.site(AMS6)?.slug).toBe(`digital-realty-ams6-${first.site(AMS6)?.id}`);
	expect(first.site('osm:way/1382917740')).toBeUndefined();
});

test('Wikidata comes after the sources of the site', () => {
	expect(first.site(AMS6)?.operator.map(({ value }) => value)).toEqual([
		'Digital Realty',
		'Digital Realty Trust'
	]);
});

test('the same input again changes nothing', () => {
	const again = run([...elements].reverse(), first.next);
	expect(again.all).toEqual(first.all);
	expect(again.ids).toEqual(first.ids);
});

test('a renamed site keeps its ID and slug', () => {
	const renamed = elements.map((element) =>
		element.id === 2745067310
			? { ...element, tags: { ...element.tags, name: 'Interxion Renamed' } }
			: element
	);
	const second = run(renamed, first.next);
	const [before, after] = [first.site(AMS6), second.site(AMS6)];
	expect(after?.name[0]?.value).toBe('Interxion Renamed');
	expect([after?.id, after?.slug]).toEqual([before?.id, before?.slug]);
	expect(diff(first.next.details, second.all)).toMatchObject({
		added: [],
		removed: [],
		changed: [{ fields: ['name'] }]
	});
});

test('a site that leaves keeps its page, leaves the map, and gets its ID back on return', () => {
	const gone = elements.filter(({ id }) => id !== 68167898);
	const id = first.site('osm:way/68167898')?.id as number;
	const second = run(gone, first.next, '2027-01-03');
	expect(second.site('osm:way/68167898')).toEqual({
		...first.site('osm:way/68167898'),
		removed: '2027-01-03'
	});
	expect(second.active.some((site) => site.id === id)).toBe(false);
	expect(second.ids).toHaveLength(first.ids.length);
	expect(second.ids.find((entry) => entry.id === id)?.removed).toBe('2027-01-03');

	const third = run(gone, second.next, '2027-01-10');
	expect(third.site('osm:way/68167898')?.removed).toBe('2027-01-03');

	const fourth = run(elements, third.next, '2027-01-17');
	expect(fourth.site('osm:way/68167898')).toMatchObject({ id, removed: null });
});

test('a removed site loses an operator that turned out to be a placeholder', () => {
	const gone = elements.filter(({ id }) => id !== 68167898);
	const site = first.site('osm:way/68167898')!;
	const details = new Map(first.next.details).set(site.id, {
		...site,
		operator: [{ value: 'Page not found', source: 'https://baxtel.com/', accessed: '2026-12-27' }]
	});
	const second = run(gone, { ...first.next, details }, '2027-01-03');
	expect(second.site('osm:way/68167898')?.operator).toEqual([]);
});

test('a new site never takes the number of a removed one', () => {
	const last = Math.max(...first.ids.map(({ id }) => id));
	const refs = first.ids.find(({ id }) => id === last)?.refs ?? [];
	const gone = elements.filter(({ type, id }) => !refs.includes(`osm:${type}/${id}`));
	const second = run(gone, first.next);
	const added: OsmElement = {
		type: 'node',
		id: 9,
		lat: 1,
		lon: 1,
		tags: { telecom: 'data_center', website: 'https://example.org/' }
	};
	const third = run([...gone, added], second.next);
	expect(third.site('osm:node/9')).toMatchObject({ id: last + 1, slug: `data-center-${last + 1}` });
});

test('a bare OpenStreetMap point is published only when another source confirms it', () => {
	const bare: OsmElement = {
		type: 'node',
		id: 9,
		lat: 52.2853219,
		lon: 4.7659822,
		tags: { telecom: 'data_center', name: 'Digital Realty AMS6' }
	};
	const alone = run([bare], nothing);
	expect(alone.site('osm:node/9')).toBeUndefined();
	expect(alone.active).toEqual([]);
	expect(alone.skipped).toContainEqual({
		ref: 'osm:node/9',
		reason: 'point with no building, operator, address or website'
	});
	const confirmed = run([...elements, bare], first.next);
	expect(confirmed.site('osm:node/9')).toBeDefined();
});

test('a site that splits leaves its ID with the half it was made for', () => {
	const id = first.site(AMS6)?.id;
	const second = run(
		elements.filter((element) => element.id !== 269242742),
		first.next
	);
	expect(second.site(AMS6)?.id).toBe(id);
	const moved = elements.map((element) =>
		element.id === 2745067310 ? { ...element, lat: 10 } : element
	);
	const split = run(moved, first.next);
	expect(split.site('osm:way/269242742')?.id).toBe(id);
	expect(split.active).toHaveLength(first.active.length + 1);
});

test.each([
	['Équinix SG3 — Süd', 'equinix-sg3-sud'],
	['Дата-центр Миран-1', 'data-tsentr-miran-1'],
	['２Ｃ棟', '2c'],
	['石狩データセンター 1', ''],
	['---', '']
])('slug of %s', (name, slug) => {
	expect(slugify(name)).toBe(slug);
});

test('a drop of more than 5% is refused', () => {
	const meta = { ...buildMeta(first.active, '2026-12-27'), total: 1000 };
	expect(findDrop(meta, 950)).toBeNull();
	expect(findDrop(meta, 949)).toContain('from 1000 to 949');
	expect(findDrop(null, 10)).toBeNull();
});

test('the lowest ID survives a merge, also without its first ref, and the other points to it', () => {
	const [a, b] = ['osm:way/269242742', AMS6];
	const last = first.site(AMS6) as Facility;
	const entry = (id: number, refs: string[]) => ({
		id,
		slug: `site-${id}`,
		refs,
		removed: null,
		mergedInto: null
	});
	const previous: Previous = {
		ids: [entry(3, ['osm:node/77', a]), entry(5, [b])],
		details: new Map([3, 5].map((id) => [id, { ...last, id }]))
	};
	const pair = elements.filter(({ id }) => id === 269242742 || id === 2745067310);
	const second = run(pair, previous, '2027-01-03');
	expect(second.active.map(({ id, slug }) => [id, slug])).toEqual([[3, 'site-3']]);
	expect(second.ids[1]).toEqual({ ...entry(5, [b]), removed: '2027-01-03', mergedInto: 3 });

	expect(run(pair, second.next, '2027-01-10').ids).toEqual(second.ids);

	const apart = pair.map((element) =>
		element.type === 'node' ? { ...element, lat: 10 } : element
	);
	const split = run(apart, second.next, '2027-01-17');
	expect(split.active.map(({ id, refs }) => [id, refs])).toEqual([
		[3, [a]],
		[5, [b]]
	]);
	expect(split.ids[1]).toMatchObject({ removed: null, mergedInto: null });
});

test('operators are counted and shown once, unless they are two companies', () => {
	const site = (value: string, country: string, operatorQid: string | null = null) =>
		({
			...first.active[0],
			country,
			operatorQid,
			operator: [{ value, source: 'https://example.com/', accessed: '2026-12-27' }]
		}) as Facility;
	const active = [
		site('Equinix', 'US', 'Q851641'),
		site('Equinix', 'US'),
		site('Equinix, Inc.', 'SG'),
		site('Switch', 'US'),
		site('Switch', 'US'),
		site('Switch Datacenters', 'NL'),
		site('NTT', 'JP', 'Q1054787'),
		site('NTT Data', 'JP', 'Q1030691')
	];
	const { operators, sites } = buildIndex(active, [], '2026-12-27');
	expect(operators).toEqual(['Equinix', 'NTT', 'NTT Data', 'Switch', 'Switch Datacenters']);
	expect(sites.map((entry) => operators[entry[2]])).toEqual([
		...['Equinix', 'Equinix', 'Equinix', 'Switch', 'Switch', 'Switch Datacenters'],
		...['NTT', 'NTT Data']
	]);
	expect(buildMeta(active, '2026-12-27').operators).toBe(5);
});

test('an operator known by item only is claimed by the element, not by the company page', () => {
	const bare: OsmElement = {
		type: 'node',
		id: 9,
		lat: 1,
		lon: 1,
		tags: { telecom: 'data_center', 'operator:wikidata': 'Q5275969' }
	};
	expect(run([bare], nothing).active[0]?.operator).toEqual([
		{
			value: 'Digital Realty Trust',
			source: 'https://www.openstreetmap.org/node/9',
			accessed: '2026-12-27'
		}
	]);
});

test('the ID map is written last', () => {
	expect([...exported(first, 'x').keys()].at(-1)).toBe('data/ids.json');
});

test('the export includes profiles, quality totals and light country APIs', () => {
	const files = exported(first, 'x');
	const profile = JSON.parse(files.get('static/data/profile.json') ?? '[]');
	expect(profile).toHaveLength(first.active.length);
	const quality = JSON.parse(files.get('static/data/quality.json') ?? '{}');
	expect(quality.total).toBe(first.active.length);
	const country = first.active[0]?.country as string;
	expect(files.has(`static/data/countries/${country}.json`)).toBe(true);
});

test('a retired ID stays in the site index, and other spellings go to the search index', () => {
	const { id, refs = [] } = first.site(AMS6) ?? {};
	const gone = elements.filter(({ type, id }) => !refs.includes(`osm:${type}/${id}`));
	const second = run(gone, first.next, '2027-01-03');
	expect(buildIndex(second.active, second.ids, 'x').retired).toEqual([[id, null, '2027-01-03']]);

	const index = buildIndex(first.active, first.ids, 'x');
	const words = buildSearch(first.active, index).find(([site]) => site === id);
	expect(words?.[1]).toBe(first.site(AMS6)?.address[0]?.value ?? null);
	expect(words).toContain('Digital Realty Trust');
	expect(words).not.toContain(first.site(AMS6)?.name[0]?.value);
});

test('a later run with the same facts differs in dates only', () => {
	const files = (result: typeof first, day: string) => [...exported(result, day).values()].join('');
	const later = run(elements, first.next, '2027-01-03');
	const [a, b] = [files(first, '2026-12-27'), files(later, '2027-01-03')];
	expect(a).not.toBe(b);
	expect(sameButDates(a, b)).toBe(true);
	expect(sameButDates(a, b.replace('"operating"', '"planned"'))).toBe(false);
});

test('a truncated or failed Overpass answer is an error', () => {
	const remark = 'runtime error: Query timed out in "query" at line 3 after 300 seconds.';
	expect(() => parseOverpass(JSON.stringify({ elements: [{}], remark }))).toThrow(remark);
	expect(() => parseOverpass('<html><body>The server is probably too busy</body></html>')).toThrow(
		'too busy'
	);
});

test('OpenStreetMap facts are dated by the data, not by the clock', () => {
	const answer = { osm3s: { timestamp_osm_base: '2026-12-20T11:48:35Z' }, elements: [{}] };
	expect(parseOverpass(JSON.stringify(answer)).fetched).toBe('2026-12-20');
	expect(() => parseOverpass(JSON.stringify({ elements: [{}] }))).toThrow('how old');
});

test('one of several official websites is not picked at random', () => {
	const website = { value: 'https://apple.com.cn/' };
	expect(readWebsite({ website, websites: { value: '1' } })).toBe(website.value);
	expect(readWebsite({ website, websites: { value: '4' } })).toBeNull();
});

test('Retry-After is read as seconds and as a date', () => {
	const now = Date.parse('2026-12-27T00:00:00Z');
	expect(retryAfterMs('120', now)).toBe(120_000);
	expect(retryAfterMs('Sun, 27 Dec 2026 00:01:00 GMT', now)).toBe(60_000);
	expect(retryAfterMs(null, now)).toBe(0);
});

const withheld = (...refs: string[]) => ({
	withheld: refs.map((ref) => ({ ref, reason: 'On request', date: '2027-01-02' }))
});
/** Everything a run would write or print, as one text. */
const everything = (result: typeof first, previous: Previous) =>
	[
		...exported(result, 'x').values(),
		summarize(
			buildMeta(result.active, 'x'),
			null,
			diff(previous.details, result.all),
			result.ids,
			result.skipped.map(({ ref, reason }) => `${ref}: ${reason}`)
		)
	].join('');

const AMS6_LISTED: CuratedFile = {
	operator: 'Digital Realty',
	entries: [
		{
			key: 'ams6',
			kind: 'site',
			name: 'Digital Realty AMS6 Listed',
			country: 'NL',
			status: 'operating',
			precision: 'address',
			position: [4.7434, 52.27654],
			positionSource: 'https://example.com/map',
			source: 'https://example.com/ams6',
			accessed: '2026-06-01'
		}
	]
};
const nearAms6 = first.site(AMS6)?.location.position ?? [0, 0];
const listed = new Map([
	[
		'digital-realty',
		{
			...AMS6_LISTED,
			entries: AMS6_LISTED.entries.map((entry) => ({ ...entry, position: nearAms6 }))
		}
	]
]);

test('a withheld site leaves every file, keeps its ID and slug, and comes back under them', () => {
	const id = first.site(AMS6)?.id;
	const second = run(elements, first.next, '2027-01-03', withheld(AMS6));
	expect(second.all.some((site) => site.id === id)).toBe(false);
	const entry = second.ids.find((one) => one.id === id);
	expect(entry).toMatchObject({ slug: first.site(AMS6)?.slug, removed: '2027-01-03' });
	expect(everything(second, first.next)).not.toContain('AMS6');
	expect(second.skipped).toContainEqual({ ref: AMS6, reason: 'withheld on request' });
	// The building the point was merged with is the same site.
	expect(second.site('osm:way/269242742')).toBeUndefined();

	const third = run(elements, second.next, '2027-01-10', withheld(AMS6));
	expect(third.ids).toEqual(second.ids);
	const back = run(elements, third.next);
	expect(back.site(AMS6)).toEqual(first.site(AMS6));
	expect(back.ids).toEqual(first.ids);
});

test('a withheld site does not come back through its other source', () => {
	const both = { curated: listed };
	const ref = 'curated:digital-realty/ams6';
	expect(run(elements, first.next, '2027-01-03', both).site(ref)?.refs).toContain(AMS6);
	const second = run(elements, first.next, '2027-01-03', { ...both, ...withheld(AMS6) });
	expect(second.site(ref)).toBeUndefined();
	expect(everything(second, first.next)).not.toContain('AMS6');

	const deleted = elements.filter(({ id }) => id !== 2745067310 && id !== 269242742);
	const third = run(deleted, second.next, '2027-01-10', { ...both, ...withheld(AMS6) });
	expect(third.site(ref)).toBeUndefined();
	expect(third.active).toHaveLength(second.active.length);
	// Redrawn elements look just like deleted ones, so the summary has to say it.
	expect(third.skipped).toContainEqual({
		ref: AMS6,
		reason: expect.stringContaining('look for a new element')
	});
});

test('a site withheld after it had left loses its last record, and nothing breaks later', () => {
	const gone = elements.filter(({ id }) => id !== 68167898);
	const second = run(gone, first.next, '2027-01-03');
	const third = run(gone, second.next, '2027-01-10', withheld('osm:way/68167898'));
	expect(third.site('osm:way/68167898')).toBeUndefined();
	const id = first.site('osm:way/68167898')?.id;
	expect(third.ids.find((entry) => entry.id === id)?.removed).toBe('2027-01-03');
	const fourth = run(gone, third.next, '2027-01-17');
	expect(fourth.ids).toEqual(third.ids);
	expect(fourth.all).toHaveLength(third.all.length);
	expect(run(elements, fourth.next, '2027-01-24').site('osm:way/68167898')?.id).toBe(id);
});

test('an active site without a record is still an error', () => {
	expect(() => run([], { ids: first.ids, details: new Map() })).toThrow('no last known record');
});

test('a withheld pair leaves the review file', () => {
	const hotel = 'osm:way/156520409';
	expect(first.reviews.some(({ b }) => b === hotel)).toBe(true);
	const second = run(elements, first.next, '2027-01-03', withheld(hotel));
	expect(JSON.stringify(second.reviews)).not.toContain(hotel);
	expect(second.skipped).toContainEqual({
		ref: hotel,
		reason: expect.stringContaining('may be the same site and stays published')
	});
	expect(second.site('osm:node/10910879064')?.removed).toBeNull();
});

test('a withheld campus gives its sites no name, a withheld site leaves the others alone', () => {
	const [campus, one, other] = ['osm:way/1333289545', 'osm:way/1454573842', 'osm:way/1454573843'];
	expect(first.site(one)?.operator[0]?.value).toBe('Meta');
	const second = run(elements, first.next, '2027-01-03', withheld(campus));
	expect(second.site(one)).toMatchObject({ operator: [], removed: null });
	expect(everything(second, first.next)).not.toContain('Meta Rosemount');
	expect(everything(second, first.next)).not.toContain('way/1333289545"');

	const third = run(elements, first.next, '2026-12-27', withheld(one));
	expect(third.site(one)).toBeUndefined();
	expect(third.site(other)).toEqual(first.site(other));
});

test('a withheld ref that matches nothing is reported', () => {
	const { skipped } = run(elements, first.next, '2027-01-03', withheld('osm:way/12'));
	expect(skipped).toContainEqual({
		ref: 'osm:way/12',
		reason: 'withheld on request, but found nowhere'
	});
});

test('curated entries nobody read for 180 days are counted', () => {
	expect(countOld(listed.values(), '2026-11-28')).toMatch(/^0 of 1 /);
	expect(countOld(listed.values(), '2026-11-29')).toMatch(/^1 of 1 /);
});

const answers = (status: number, headers = {}) => {
	const fetch = vi.fn(async () => new Response('<html>busy</html>', { status, headers }));
	vi.stubGlobal('fetch', fetch);
	vi.spyOn(console, 'error').mockImplementation(() => {});
	return fetch;
};

test('a busy server is asked six times, a refusal or a long wait ends the run at once', async () => {
	const busy = answers(504);
	await expect(request('https://example.com/')).rejects.toThrow('HTTP 504, gave up after 6 tries');
	expect(busy).toHaveBeenCalledTimes(6);
	const refused = answers(403);
	await expect(request('https://example.com/')).rejects.toThrow('HTTP 403');
	expect(refused).toHaveBeenCalledTimes(1);
	const later = answers(429, { 'Retry-After': '86400' });
	await expect(request('https://example.com/')).rejects.toThrow('HTTP 429');
	expect(later).toHaveBeenCalledTimes(1);
});
