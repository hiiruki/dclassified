import {
	existsSync,
	openSync,
	closeSync,
	readFileSync,
	readdirSync,
	readSync,
	statSync
} from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as v from 'valibot';
import { repairCity, repairText } from '../pipeline/clean.ts';
import { isPlaceholderOperator, isQuoted } from '../pipeline/directories.ts';
import { isLostHost } from '../pipeline/normalize.ts';
import {
	ChangeLogSchema,
	CuratedFileSchema,
	DatasheetArchiveSchema,
	DetailsSchema,
	DirectoryFactsSchema,
	DirectoryFileSchema,
	IdMapSchema,
	LocationCheckFileSchema,
	LogoFileSchema,
	LogosSchema,
	MetaSchema,
	OperatorDetailsSchema,
	OperatorWebsitesSchema,
	OsmRejectedSchema,
	QualitySchema,
	SearchIndexSchema,
	SiteFactsSchema,
	SiteIndexSchema,
	SiteProfileSchema,
	WithheldSchema,
	type Facility
} from '../src/lib/data/schema.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const path = (relative: string) => `${root}${relative}`;
const json = (relative: string): unknown => JSON.parse(readFileSync(path(relative), 'utf8'));
const jsonFiles = (relative: string) =>
	existsSync(path(relative))
		? readdirSync(path(relative))
				.filter((name) => name.endsWith('.json'))
				.sort()
		: [];

const errors: string[] = [];
const warnings: string[] = [];
const info: string[] = [];
let errorCount = 0;
let warningCount = 0;

function fail(message: string) {
	errorCount++;
	if (errors.length < 60) errors.push(message);
}
function warn(message: string) {
	warningCount++;
	if (warnings.length < 60) warnings.push(message);
}
function parse<T extends v.GenericSchema>(
	name: string,
	schema: T,
	data: unknown
): v.InferOutput<T> | undefined {
	const result = v.safeParse(schema, data);
	if (result.success) return result.output;
	for (const issue of result.issues.slice(0, 4)) {
		const where = v.getDotPath(issue) ?? '(root)';
		fail(`${name}: ${where} ${issue.message}`);
	}
	return undefined;
}
function readSchema<T extends v.GenericSchema>(
	name: string,
	schema: T
): v.InferOutput<T> | undefined {
	if (!existsSync(path(name))) {
		fail(`${name} is missing`);
		return undefined;
	}
	return parse(name, schema, json(name));
}

// 1. Schemas and consistency between generated files.
const meta = readSchema('static/data/meta.json', MetaSchema);
const quality = readSchema('static/data/quality.json', QualitySchema);
const index = readSchema('static/data/index.json', SiteIndexSchema);
const profile = readSchema('static/data/profile.json', SiteProfileSchema);
const search = readSchema('static/data/search.json', SearchIndexSchema);
const ids = readSchema('data/ids.json', IdMapSchema);
const withheld = readSchema('data/withheld.json', WithheldSchema);
const logs = readSchema('static/data/changes.json', ChangeLogSchema);
const changeLog = readSchema('data/changes.json', ChangeLogSchema);
const staticLogos = readSchema('static/data/logos.json', LogosSchema);
const operatorDetails = readSchema('data/operator-details.json', OperatorDetailsSchema) ?? [];
const operatorDatasheets = readSchema('data/operator-datasheets.json', OperatorDetailsSchema) ?? [];
const datasheetArchive = readSchema('data/datasheets.json', DatasheetArchiveSchema);
const locationChecks = readSchema('data/location-checks.json', LocationCheckFileSchema);
const osmRejected = readSchema('data/osm-rejected.json', OsmRejectedSchema);
const operatorWebsites = readSchema('data/operator-websites.json', OperatorWebsitesSchema);
const logoCatalogs = [
	readSchema('data/logos.json', LogoFileSchema),
	readSchema('data/logos-baxtel.json', LogoFileSchema),
	readSchema('data/logos-official.json', LogoFileSchema)
];
for (const name of jsonFiles('data/curated/')) {
	readSchema(`data/curated/${name}`, CuratedFileSchema);
}
const listingOf = new Map<string, Parameters<typeof isQuoted>[0]>();
for (const name of jsonFiles('data/directories/')) {
	const file = readSchema(`data/directories/${name}`, DirectoryFileSchema);
	for (const entry of file?.entries ?? []) {
		listingOf.set(`${name.slice(0, -'.json'.length)}:${entry.key}`, entry);
	}
}
const factKeys = new Set<string>();
for (const fact of readSchema('data/directory-facts.json', DirectoryFactsSchema) ?? []) {
	const { ref, quote, ...values } = fact;
	for (const field of Object.keys(values)) {
		if (factKeys.has(`${ref} ${field}`)) fail(`data/directory-facts.json repeats ${ref} ${field}`);
		factKeys.add(`${ref} ${field}`);
	}
	const listing = listingOf.get(ref);
	if (!listing || !isQuoted(listing, quote)) {
		warn(`directory fact of ${ref}: the listing no longer says "${quote}"`);
	}
}

const all: Facility[] = [];
let detailSchemaErrors = 0;
for (const name of jsonFiles('static/data/details/')) {
	const data = json('static/data/details/' + name);
	const result = v.safeParse(DetailsSchema, data);
	if (!result.success) {
		detailSchemaErrors++;
		const issue = result.issues[0];
		fail(`static/data/details/${name}: ${v.getDotPath(issue) ?? '(root)'} ${issue.message}`);
	}
	if (Array.isArray(data)) all.push(...(data as Facility[]));
}
if (detailSchemaErrors > 0)
	info.push(`${detailSchemaErrors} detail files failed schema validation`);

const active = all.filter((facility) => facility.removed === null);
const activeIds = new Set(active.map((facility) => facility.id));

if (meta && meta.total !== active.length) {
	fail(`meta.total ${meta.total} differs from ${active.length} active facilities`);
}
if (quality && quality.total !== active.length) {
	fail(`quality.total ${quality.total} differs from ${active.length} active facilities`);
}
if (index && index.sites.length !== active.length) {
	fail(`index sites ${index.sites.length} differs from ${active.length} active facilities`);
}
if (profile && profile.length !== active.length) {
	fail(`profile rows ${profile.length} differs from ${active.length} active facilities`);
}
if (index) {
	const indexed = new Set(index.sites.map((row) => row[0]));
	for (const id of activeIds) {
		if (!indexed.has(id)) fail(`active site ${id} is missing from the index`);
	}
}
if (profile) {
	const profiled = new Set(profile.map((row) => row[0]));
	for (const id of activeIds) {
		if (!profiled.has(id)) fail(`active site ${id} is missing from the profile`);
	}
}

const idSet = new Set<number>();
const slugSet = new Set<string>();
for (const entry of ids ?? []) {
	if (idSet.has(entry.id)) fail(`data/ids.json repeats id ${entry.id}`);
	if (slugSet.has(entry.slug)) fail(`data/ids.json repeats slug ${entry.slug}`);
	idSet.add(entry.id);
	slugSet.add(entry.slug);
}
const facilityIds = new Set<number>();
const facilitySlugs = new Set<string>();
for (const facility of all) {
	if (facilityIds.has(facility.id)) fail(`details repeat id ${facility.id}`);
	if (facilitySlugs.has(facility.slug)) fail(`details repeat slug ${facility.slug}`);
	facilityIds.add(facility.id);
	facilitySlugs.add(facility.slug);
	if (!idSet.has(facility.id)) fail(`facility ${facility.id} is missing from data/ids.json`);
}
const withheldRefs = new Set((withheld ?? []).map((entry) => entry.ref));
const rejectedRefs = new Set((osmRejected?.entries ?? []).map((entry) => entry.ref));
const publishedRefs = new Set(all.flatMap((facility) => facility.refs));
for (const ref of withheldRefs) {
	if (publishedRefs.has(ref)) fail(`withheld ref ${ref} is published`);
}
for (const ref of rejectedRefs) {
	if (active.some((facility) => facility.refs.includes(ref)))
		fail(`rejected OpenStreetMap element ${ref} is published`);
}
const websiteOperators = new Set<string>();
for (const entry of operatorWebsites?.entries ?? []) {
	const key = `${entry.operator}\0${entry.country ?? ''}`;
	if (websiteOperators.has(key))
		fail(`data/operator-websites.json repeats ${entry.operator} (${entry.country ?? 'global'})`);
	websiteOperators.add(key);
	if (isLostHost(entry.website)) fail(`operator website ${entry.website} is a lost domain`);
}

// 2. Field quality and cleansing checks.
const PLACEHOLDER_NAME =
	/^(?:test\b|peeringdb example facility\b|example facility\b|untitled\b|placeholder\b)/i;
const today = new Date().toISOString().slice(0, 10);

function validWebUrl(value: string) {
	try {
		const url = new URL(value);
		return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
	} catch {
		return false;
	}
}
function validDate(value: string) {
	return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
}

const FACT_FIELDS = [
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'lotSize',
	'networks',
	'carriers',
	'ixs'
] as const;
const conflictCounts = Object.fromEntries(FACT_FIELDS.map((field) => [field, 0])) as Record<
	(typeof FACT_FIELDS)[number],
	number
>;
let futureYears = 0;
const damaged: string[] = [];
const impossible: string[] = [];
let hugeCapacity = 0;
let shortDescriptions = 0;
const placeholderNames: string[] = [];
const placeholderOperators: string[] = [];
const photoPaths = new Set<string>();
const detailWebsites = new Set<string>();

function checkClaims(facility: Facility) {
	for (const [field, value] of Object.entries(facility)) {
		if (!Array.isArray(value)) continue;
		if (field === 'location' || field === 'footprint' || field === 'refs' || field === 'photos') {
			// Photos are strings, not claims; refs and location are checked elsewhere.
			if (field === 'photos') {
				for (const claim of value as { value?: string }[]) {
					if (claim?.value) photoPaths.add(claim.value);
				}
			}
			continue;
		}
		for (const claim of value) {
			if (!claim || typeof claim !== 'object' || !('source' in claim)) continue;
			const typed = claim as { source: string; accessed: string };
			if (!validWebUrl(typed.source))
				fail(`facility ${facility.id}: invalid source URL ${typed.source}`);
			if (!validDate(typed.accessed))
				fail(`facility ${facility.id}: invalid accessed date ${typed.accessed}`);
			if (typed.accessed > today)
				warn(`facility ${facility.id}: accessed date ${typed.accessed} is in the future`);
		}
	}
	const name = facility.name[0]?.value ?? '';
	if (PLACEHOLDER_NAME.test(name)) placeholderNames.push(`${facility.id} ${name}`);
	const operator = facility.operator[0]?.value ?? '';
	if (operator && isPlaceholderOperator(operator)) {
		placeholderOperators.push(`${facility.id} ${operator}`);
	}
	for (const field of FACT_FIELDS) {
		const values = new Set((facility[field] ?? []).map((claim) => JSON.stringify(claim.value)));
		if (values.size > 1) {
			conflictCounts[field]++;
			fail(`facility ${facility.id}: conflicting ${field} claims`);
		}
	}
	const texts = [
		facility.name,
		facility.operator,
		facility.address,
		facility.city,
		facility.description
	];
	for (const { value } of texts.flatMap((claims) => claims ?? [])) {
		if (value !== repairText(value)) damaged.push(`${facility.id} ${value.slice(0, 60)}`);
	}
	for (const { value } of facility.city) {
		if (value !== repairCity(value)) damaged.push(`${facility.id} city ${value}`);
	}
	for (const claims of [facility.certifications, facility.technical, facility.connectivity]) {
		const short = claims?.[0]?.value.filter((item) => item.length === 1).length ?? 0;
		if (short > 2) damaged.push(`${facility.id} has a list of single letters`);
	}
	const yearClaim = facility.yearBuilt?.[0];
	const year = yearClaim?.value;
	const readIn = Number((yearClaim?.accessed ?? today).slice(0, 4));
	const isOperating = facility.status[0]?.value === 'operating';
	if (year !== undefined && (isOperating ? year > readIn : year < readIn)) {
		impossible.push(`${facility.id} is ${facility.status[0]?.value} but built in ${year}`);
	}
	for (const claim of facility.website) {
		if (isLostHost(claim.value)) impossible.push(`${facility.id} links to ${claim.value}`);
	}
	const capacity = facility.capacityMw?.[0]?.value;
	if (capacity !== undefined && capacity > 1000) hugeCapacity++;
	if (year !== undefined && year > new Date().getFullYear()) futureYears++;
	const description = facility.description?.[0]?.value;
	if (description !== undefined && description.length < 30) shortDescriptions++;
	for (const claim of facility.website) detailWebsites.add(claim.value);
	if (facility.pue?.[0] && (facility.pue[0].value <= 1 || facility.pue[0].value > 10)) {
		fail(`facility ${facility.id}: PUE is not between 1 and 10`);
	}
	const tech = facility.technicalSpace?.[0]?.value;
	if (tech !== undefined && !/\d/.test(tech))
		warn(`facility ${facility.id}: technical space has no number: ${tech}`);
}
for (const facility of active) checkClaims(facility);
if (placeholderNames.length > 0) {
	fail(`placeholder site names: ${placeholderNames.slice(0, 5).join('; ')}`);
}
if (placeholderOperators.length > 0) {
	fail(`placeholder operators: ${placeholderOperators.slice(0, 5).join('; ')}`);
}
if (damaged.length > 0) {
	fail(`${damaged.length} damaged texts: ${damaged.slice(0, 5).join('; ')}`);
}
if (impossible.length > 0) {
	fail(`${impossible.length} impossible facts: ${impossible.slice(0, 5).join('; ')}`);
}
if (search && search.length > active.length) fail('search index has more rows than active sites');

// 3. Operator pages.
const detailKeys = new Set<string>();
const websiteCounts = new Map<string, number>();
for (const facility of active) {
	const seen = new Set(facility.website.map((claim) => claim.value));
	for (const value of seen) websiteCounts.set(value, (websiteCounts.get(value) ?? 0) + 1);
}
let detailCount = 0;
for (const [name, list] of [
	['operator-details', operatorDetails],
	['operator-datasheets', operatorDatasheets]
] as const) {
	const sources = new Set<string>();
	for (const entry of list) {
		detailCount++;
		const key = `${entry.website}|${entry.source}`;
		if (sources.has(key)) fail(`data/${name}.json repeats ${entry.website} from ${entry.source}`);
		sources.add(key);
		detailKeys.add(entry.website);
		if (!validWebUrl(entry.website) || !validWebUrl(entry.source)) {
			fail(`${name} ${entry.website}: invalid URL`);
		}
		if (!validDate(entry.accessed) || entry.accessed > today) {
			fail(`${name} ${entry.website}: invalid accessed date ${entry.accessed}`);
		}
		// An expired domain answers with gambling or a sales page. Add its host to `taken` in
		// data/lost-hosts.json and remove the entry.
		if (/casino|казино|slot gacor|buy this domain/i.test(entry.description ?? '')) {
			fail(`${name} ${entry.website}: the description is not about a data center`);
		}
		if (!detailWebsites.has(entry.website)) {
			warn(`${name} ${entry.website} is not a current website claim`);
		}
		if ((websiteCounts.get(entry.website) ?? 0) !== 1) {
			warn(`${name} ${entry.website} is shared by several sites`);
		}
	}
}

const activeRefs = new Set(active.flatMap(({ refs }) => refs));
const siteFactKeys = new Set<string>();
for (const fact of readSchema('data/site-facts.json', SiteFactsSchema) ?? []) {
	const { ref, source, accessed, evidence: _evidence, ...values } = fact;
	if (!activeRefs.has(ref)) warn(`site fact of ${ref} belongs to no active site`);
	if (isLostHost(source)) fail(`site fact of ${ref}: ${source} is a lost domain`);
	if (!validDate(accessed) || accessed > today) fail(`site fact of ${ref}: date ${accessed}`);
	for (const field of Object.keys(values)) {
		if (siteFactKeys.has(`${ref} ${field}`)) fail(`data/site-facts.json repeats ${ref} ${field}`);
		siteFactKeys.add(`${ref} ${field}`);
	}
}

// 3b. Location checks from independent geocoders.
const locationVerdicts = { confirmed: 0, corrected: 0, mismatch: 0, unverified: 0 };
if (locationChecks) {
	if (!validDate(locationChecks.generated) || locationChecks.generated > today) {
		fail(`data/location-checks.json has invalid generated date ${locationChecks.generated}`);
	}
	const byId = new Map(active.map((facility) => [facility.id, facility]));
	const seen = new Set<number>();
	for (const entry of locationChecks.entries) {
		if (seen.has(entry.id)) fail(`data/location-checks.json repeats site ${entry.id}`);
		seen.add(entry.id);
		locationVerdicts[entry.verdict]++;
		const facility = byId.get(entry.id);
		if (!facility) {
			warn(`location check ${entry.id} is not an active site`);
			continue;
		}
		if (facility.address[0]?.value !== entry.address) {
			warn(`location check ${entry.id} address differs from the site address`);
		}
		const samePosition = (a: [number, number], b: [number, number]) =>
			Math.abs(a[0] - b[0]) <= 1e-6 && Math.abs(a[1] - b[1]) <= 1e-6;
		if (entry.correction) {
			if (entry.verdict !== 'corrected') {
				fail(`location check ${entry.id} has a correction without corrected verdict`);
			}
			if (
				!samePosition(facility.location.position, entry.correction.position) ||
				facility.location.precision !== entry.correction.precision ||
				facility.location.source !== entry.correction.source
			) {
				// A source that moved the site or changed its address since the check makes it stale.
				const isStale =
					facility.address[0]?.value !== entry.address ||
					!samePosition(facility.location.position, entry.position);
				(isStale ? warn : fail)(`location check ${entry.id} correction was not applied`);
			}
		} else if (
			!samePosition(facility.location.position, entry.position) ||
			facility.location.precision !== entry.precision ||
			facility.location.source !== entry.locationSource
		) {
			warn(`location check ${entry.id} no longer matches the site location`);
		}
		for (const check of entry.checks) {
			if (!validWebUrl(check.url) || !validDate(check.accessed)) {
				fail(`location check ${entry.id}: invalid source URL or date`);
			}
			if (check.accessed > today) {
				warn(`location check ${entry.id}: accessed date ${check.accessed} is in the future`);
			}
			if (check.matched && !check.position) {
				fail(`location check ${entry.id}: matched ${check.source} has no position`);
			}
			if (check.matched && check.distanceM === undefined) {
				fail(`location check ${entry.id}: matched ${check.source} has no distance`);
			}
		}
	}
	info.push(
		`location checks: ${locationChecks.entries.length} sites (` +
			Object.entries(locationVerdicts)
				.map(([verdict, count]) => `${verdict} ${count}`)
				.join(', ') +
			')'
	);
}

// 4. Photos and logos.
function header(file: string, length: number) {
	const fd = openSync(file, 'r');
	try {
		const buffer = Buffer.alloc(length);
		const count = readSync(fd, buffer, 0, length, 0);
		return buffer.subarray(0, count);
	} finally {
		closeSync(fd);
	}
}
function isImage(file: string) {
	if (!existsSync(file) || statSync(file).size === 0) return false;
	const bytes = header(file, 16);
	if (bytes.length < 12) return false;
	if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return true;
	if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
		return true;
	if (
		bytes.subarray(0, 4).equals(Buffer.from('RIFF')) &&
		bytes.subarray(8, 12).equals(Buffer.from('WEBP'))
	)
		return true;
	if (
		bytes.subarray(0, 6).toString('ascii') === 'GIF87a' ||
		bytes.subarray(0, 6).toString('ascii') === 'GIF89a'
	)
		return true;
	if (bytes.subarray(4, 8).equals(Buffer.from('ftyp'))) return true;
	return false;
}

let checkedPhotos = 0;
let missingPhotos = 0;
const photoDir = path('static/photos');
if (existsSync(photoDir)) {
	for (const photo of photoPaths) {
		const relative = photo.replace(/^\/photos\//, '');
		const file = `${photoDir}/${relative}`;
		checkedPhotos++;
		if (!existsSync(file)) {
			missingPhotos++;
			if (missingPhotos <= 5) fail(`photo file missing for ${photo}`);
		} else if (!isImage(file)) {
			fail(`photo file is not a valid image: ${photo}`);
		}
	}
	if (missingPhotos > 5) fail(`${missingPhotos} referenced photos are missing locally`);
	const localPhotos = new Set<string>();
	const walkPhotos = (folder: string, prefix: string) => {
		for (const entry of readdirSync(folder, { withFileTypes: true })) {
			const full = `${folder}/${entry.name}`;
			if (entry.isDirectory()) walkPhotos(full, `${prefix}${entry.name}/`);
			else localPhotos.add(`${prefix}${entry.name}`);
		}
	};
	walkPhotos(photoDir, '/photos/');
	let unusedPhotos = 0;
	for (const file of localPhotos) if (!photoPaths.has(file)) unusedPhotos++;
	info.push(
		`${checkedPhotos} referenced photos checked in static/photos; ` +
			`${unusedPhotos} local files not referenced`
	);
} else {
	info.push('static/photos is not present; photo bytes were not checked');
}

const rejectedLogos = existsSync(path('data/logos-rejected.json'))
	? JSON.parse(readFileSync(path('data/logos-rejected.json'), 'utf8')).entries.map(
			(entry: { key: string }) => entry.key
		)
	: [];
const rejectedKeys = new Set<string>(rejectedLogos);
const catalogKeys = new Set<string>();
let catalogEntries = 0;
for (const catalog of logoCatalogs) {
	if (!catalog) continue;
	for (const entry of catalog.entries) {
		catalogEntries++;
		if (catalogKeys.has(entry.key)) fail(`logo catalogs repeat key ${entry.key}`);
		if (rejectedKeys.has(entry.key)) fail(`logo catalog includes rejected logo ${entry.key}`);
		catalogKeys.add(entry.key);
		if (entry.path !== `/logos/operators/${entry.key}.webp`) {
			warn(`logo catalog ${entry.key} has unexpected path ${entry.path}`);
		}
	}
}
let checkedLogos = 0;
let missingLogos = 0;
let brokenLogos = 0;
const logoCatalogDir = path('data/logos');
if (existsSync(logoCatalogDir)) {
	for (const [variant, folder] of [
		['operators', 'data/logos/operators'],
		['color', 'data/logos/color']
	] as const) {
		if (!existsSync(path(folder))) {
			warn(`${folder} is missing`);
			continue;
		}
		for (const key of catalogKeys) {
			const file = path(`${folder}/${key}.webp`);
			checkedLogos++;
			if (!existsSync(file)) {
				missingLogos++;
				if (missingLogos <= 5) fail(`logo file missing for ${variant} ${key}`);
			} else if (!isImage(file)) {
				brokenLogos++;
				if (brokenLogos <= 5) fail(`broken logo file ${variant} ${key}`);
			}
		}
	}
	if (missingLogos > 5) fail(`${missingLogos} catalog logos are missing from data/logos`);
	info.push(`${catalogEntries} catalog logos, ${checkedLogos} files checked in data/logos`);
} else {
	info.push('data/logos is not present; logo bytes were not checked');
}

const imageSizes = existsSync(path('static/data/image-sizes.json'))
	? (json('static/data/image-sizes.json') as Record<string, unknown>)
	: {};
if (!existsSync(path('static/data/image-sizes.json')))
	fail('static/data/image-sizes.json is missing');
let referencedLogos = 0;
let missingMirrorLogos = 0;
for (const [operator, logo] of Object.entries(staticLogos ?? {})) {
	referencedLogos++;
	if (!logo.path.startsWith('/logos/operators/')) {
		fail(`static/data/logos.json ${operator}: unexpected path ${logo.path}`);
		continue;
	}
	const key = logo.path.slice('/logos/operators/'.length, -'.webp'.length);
	if (!catalogKeys.has(key))
		fail(`static/data/logos.json ${operator} points to unknown logo ${key}`);
	const size = imageSizes[logo.path];
	if (
		!Array.isArray(size) ||
		size.length !== 2 ||
		typeof size[0] !== 'number' ||
		typeof size[1] !== 'number' ||
		size[0] <= 0 ||
		size[1] <= 0
	)
		fail(`static/data/image-sizes.json missing size for ${logo.path}`);
	if (
		existsSync(path('static/logos/operators')) &&
		!existsSync(path('static/logos/operators/' + key + '.webp'))
	) {
		// The mirror is a local preview copy; the catalog files above are the verified source.
		missingMirrorLogos++;
	}
}
info.push(
	`${referencedLogos} operator logos published` +
		(missingMirrorLogos ? `, ${missingMirrorLogos} local preview copies absent` : '')
);

// 4b. Offline datasheets.
const archivedDatasheets = new Set<string>();
if (datasheetArchive) {
	let checkedPdfs = 0;
	for (const entry of datasheetArchive.entries) {
		if (archivedDatasheets.has(entry.url)) fail(`data/datasheets.json repeats ${entry.url}`);
		archivedDatasheets.add(entry.url);
		if (entry.status !== 'downloaded') continue;
		if (!entry.file || entry.bytes === undefined || !entry.sha256) {
			fail(`data/datasheets.json ${entry.url}: incomplete downloaded entry`);
			continue;
		}
		if (!entry.file.startsWith('/datasheets/')) {
			fail(`datasheet entry has unexpected R2 path: ${entry.file}`);
		}
		checkedPdfs++;
	}
	const datasheetUrls = new Set<string>();
	for (const facility of active)
		for (const claim of facility.datasheet ?? []) datasheetUrls.add(claim.value);
	let uncovered = 0;
	for (const url of datasheetUrls) if (!archivedDatasheets.has(url)) uncovered++;
	info.push(
		`${datasheetArchive.entries.length} datasheet entries, ${checkedPdfs} PDFs mirrored in R2; ` +
			`${uncovered} active datasheet URLs not in archive`
	);
}

// 5. Report.
info.push(
	`${active.length} active sites, ${all.length - active.length} removed; ` +
		`${withheldRefs.size} withheld refs; ${detailCount} operator fact entries; ` +
		`${catalogEntries} logo catalog entries`
);
info.push(
	`conflicting fact claims: ` +
		FACT_FIELDS.map((field) => `${field} ${conflictCounts[field]}`).join(', ') +
		`; ${hugeCapacity} sites over 1000 MW, ${futureYears} future years, ` +
		`${shortDescriptions} short descriptions`
);
if (changeLog && logs && logs.length < changeLog.length) {
	warn('static/data/changes.json is shorter than data/changes.json');
}

console.log('Dataset verification');
for (const line of info) console.log(`  ${line}`);
if (warnings.length > 0) {
	console.log(`Warnings (${warningCount})`);
	for (const line of warnings) console.log(`  - ${line}`);
	if (warningCount > warnings.length)
		console.log(`  ... and ${warningCount - warnings.length} more`);
}
if (errors.length > 0) {
	console.log(`Errors (${errorCount})`);
	for (const line of errors) console.log(`  - ${line}`);
	if (errorCount > errors.length) console.log(`  ... and ${errorCount - errors.length} more`);
	process.exitCode = 1;
} else {
	console.log('No errors.');
}
