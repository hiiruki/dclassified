import * as v from 'valibot';

/** Most to least precise. The site index stores positions in this array. */
export const PRECISIONS = ['building', 'address', 'city', 'country'] as const;
/** The site index stores positions in this array. */
export const STATUSES = ['operating', 'construction', 'planned'] as const;
/** A `region` is a cloud region an operator publishes without naming its buildings. */
export const KINDS = ['site', 'region'] as const;

export type Precision = (typeof PRECISIONS)[number];
export type Status = (typeof STATUSES)[number];

const Text = v.pipe(v.string(), v.trim(), v.nonEmpty());
const IsoDate = v.pipe(v.string(), v.isoDate());
/** Source text is untrusted: only http and https links ever reach the page. */
const WebUrl = v.pipe(v.string(), v.url(), v.regex(/^https?:\/\//i));
/** A photograph served from our own origin, under the prefix the Worker reads from R2. */
const PhotoPath = v.pipe(v.string(), v.regex(/^\/photos\/[a-z0-9][a-z0-9/_-]*\.[a-z0-9]{2,5}$/));
/** An operator logo, served like `/photos/`. */
const LogoPath = v.pipe(v.string(), v.regex(/^\/logos\/[a-z0-9][a-z0-9/_-]*\.[a-z0-9]{2,5}$/));
/** A photo URL as a directory publishes it. Only these hosts are taken. */
const PhotoSource = v.pipe(
	v.string(),
	v.url(),
	v.regex(
		/^https:\/\/(static\.datacentermap\.com\/|cdn\.baxtel\.com\/data-center\/[a-z0-9-]+\/photos\/)[^\s"<>\x27]+$/
	)
);
const Slug = v.pipe(v.string(), v.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));
const Id = v.pipe(v.number(), v.integer(), v.minValue(1));
const CountryCode = v.pipe(v.string(), v.regex(/^[A-Z]{2}$/));
const Count = v.pipe(v.number(), v.integer(), v.minValue(0));
const LonLat = v.tuple([
	v.pipe(v.number(), v.minValue(-180), v.maxValue(180)),
	v.pipe(v.number(), v.minValue(-90), v.maxValue(90))
]);
/** `osm:way/123`, `curated:aws/ap-southeast-3`, `wikidata:Q42`, `peeringdb:fac/1`, `baxtel:slug` */
const Ref = v.pipe(
	v.string(),
	v.regex(/^(osm|curated|wikidata|peeringdb|baxtel|datacentermap|datacentreinfo):\S+$/)
);

/**
 * Every published value with its source. The first claim is the one displayed;
 * the rest are kept because sources disagree. Empty means no public record.
 */
const claims = <T extends v.GenericSchema>(value: T) =>
	v.array(v.strictObject({ value, source: WebUrl, accessed: IsoDate }));

export const FacilitySchema = v.strictObject({
	id: Id,
	slug: Slug,
	kind: v.picklist(KINDS),
	name: claims(Text),
	operator: claims(Text),
	/** Wikidata item of the displayed operator. */
	operatorQid: v.nullable(v.pipe(v.string(), v.regex(/^Q\d+$/))),
	address: claims(Text),
	city: claims(Text),
	/** ISO 3166-1 alpha-2, derived from the position. */
	country: CountryCode,
	status: v.pipe(claims(v.picklist(STATUSES)), v.minLength(1)),
	capacityMw: claims(v.pipe(v.number(), v.gtValue(0))),
	website: claims(WebUrl),
	/** More about the site, where a directory or its operator publishes it. */
	description: v.optional(claims(Text)),
	yearBuilt: v.optional(
		claims(v.pipe(v.number(), v.integer(), v.minValue(1800), v.maxValue(2100)))
	),
	pue: v.optional(claims(v.pipe(v.number(), v.gtValue(0), v.maxValue(10)))),
	utility: v.optional(claims(Text)),
	lotSize: v.optional(claims(Text)),
	/** Networks, carriers and internet exchanges present, as PeeringDB counts them. */
	networks: v.optional(claims(Count)),
	carriers: v.optional(claims(Count)),
	ixs: v.optional(claims(Count)),
	/** Photographs of the site, from the listings that link them. */
	photos: v.optional(claims(PhotoPath)),
	/** Facts a directory checked against the operator's own publication. */
	tier: v.optional(claims(Text)),
	technicalSpace: v.optional(claims(Text)),
	certifications: v.optional(claims(v.array(Text))),
	connectivity: v.optional(claims(v.array(Text))),
	technical: v.optional(claims(v.array(Text))),
	sustainability: v.optional(claims(v.array(Text))),
	conveniences: v.optional(claims(v.array(Text))),
	security: v.optional(claims(v.array(Text))),
	datasheet: v.optional(claims(WebUrl)),
	location: v.strictObject({
		position: LonLat,
		precision: v.picklist(PRECISIONS),
		source: WebUrl,
		accessed: IsoDate
	}),
	/** Outer rings of the building, only when precision is `building`. */
	footprint: v.nullable(v.pipe(v.array(v.pipe(v.array(LonLat), v.minLength(4))), v.minLength(1))),
	refs: v.pipe(v.array(Ref), v.minLength(1)),
	/** Date a source last confirmed this record. */
	checked: IsoDate,
	/** Date the site left every source. Its page and ID stay. */
	removed: v.nullable(IsoDate)
});
export type Facility = v.InferOutput<typeof FacilitySchema>;

/** `static/data/details/<country>.json` */
export const DetailsSchema = v.array(FacilitySchema);

/** `static/data/index.json`, everything the map needs and nothing else. */
export const SiteIndexSchema = v.strictObject({
	generated: IsoDate,
	operators: v.array(Text),
	countries: v.array(CountryCode),
	cities: v.array(Text),
	/**
	 * id, name, operator index or -1, country index, status index, precision index, lon, lat,
	 * city index or -1
	 */
	sites: v.array(
		v.tuple([
			Id,
			v.nullable(Text),
			v.pipe(v.number(), v.integer(), v.minValue(-1)),
			Count,
			v.pipe(Count, v.maxValue(STATUSES.length - 1)),
			v.pipe(Count, v.maxValue(PRECISIONS.length - 1)),
			LonLat.items[0],
			LonLat.items[1],
			v.pipe(v.number(), v.integer(), v.minValue(-1))
		])
	),
	/** IDs no longer in use, for old links: id, the ID it was merged into, date it left. */
	retired: v.array(v.tuple([Id, v.nullable(Id), IsoDate]))
});
export type SiteIndex = v.InferOutput<typeof SiteIndexSchema>;

/** `static/data/profile.json`: the filterable facts of every active site, id first. */
export const SiteProfileSchema = v.array(
	v.tuple([
		Id,
		v.nullable(v.pipe(v.number(), v.gtValue(0))),
		v.nullable(v.pipe(v.number(), v.gtValue(0), v.maxValue(10))),
		v.nullable(v.pipe(v.number(), v.integer(), v.minValue(1800), v.maxValue(2100))),
		v.nullable(Text),
		v.nullable(Count)
	])
);
export type SiteProfile = v.InferOutput<typeof SiteProfileSchema>;

/** `static/data/quality.json`: how complete the published dataset is. */
export const QualitySchema = v.strictObject({
	generated: IsoDate,
	total: Count,
	fields: v.record(v.string(), Count),
	sources: v.record(v.string(), Count),
	reviews: Count
});
export type Quality = v.InferOutput<typeof QualitySchema>;

/** `data/changes.json` and `static/data/changes.json`: changes between dataset runs. */
export const ChangeLogSchema = v.array(
	v.strictObject({
		date: IsoDate,
		kind: v.picklist(['baseline', 'added', 'removed', 'changed']),
		id: v.optional(Id),
		slug: v.optional(Slug),
		name: v.optional(Text),
		fields: v.optional(v.array(Text)),
		count: v.optional(Count)
	})
);
export type ChangeEntry = v.InferOutput<typeof ChangeLogSchema>[number];
export type ChangeLog = v.InferOutput<typeof ChangeLogSchema>;

/**
 * `static/data/search.json`: what a site can also be found by and the site index does not hold: id,
 * address, then other names, operators, cities and addresses. Sites without any are left out.
 */
export const SearchIndexSchema = v.array(v.tupleWithRest([Id, v.nullable(Text)], Text));
export type SearchIndex = v.InferOutput<typeof SearchIndexSchema>;

/** `static/data/meta.json`, inlined into prerendered pages. */
export const MetaSchema = v.strictObject({
	generated: IsoDate,
	total: Count,
	operators: Count,
	countries: Count,
	precision: v.strictObject({ building: Count, address: Count, city: Count, country: Count }),
	status: v.strictObject({ operating: Count, construction: Count, planned: Count })
});
export type Meta = v.InferOutput<typeof MetaSchema>;

/** `data/ids.json`. Append-only: IDs and slugs are public URLs. */
export const IdMapSchema = v.array(
	v.strictObject({
		id: Id,
		slug: Slug,
		refs: v.pipe(v.array(Ref), v.minLength(1)),
		removed: v.nullable(IsoDate),
		/** The ID that stayed when two sites turned out to be one. */
		mergedInto: v.nullable(Id)
	})
);
export type IdMap = v.InferOutput<typeof IdMapSchema>;

/** `data/withheld.json`: records left out on request. The reason is public, so it names no one. */
export const WithheldSchema = v.array(
	v.strictObject({
		ref: v.pipe(
			v.string(),
			v.regex(
				/^(osm:(node|way|relation)\/\d+|curated:[a-z0-9-]+\/[a-z0-9-]+|peeringdb:fac\/\d+|baxtel:[a-z0-9-]+|datacentermap:\d+|datacentreinfo:[a-z0-9-]+)$/
			)
		),
		reason: Text,
		date: IsoDate
	})
);
export type Withheld = v.InferOutput<typeof WithheldSchema>;

/** Official operator websites used to fill a site whose own sources gave none. */
export const OperatorWebsitesSchema = v.strictObject({
	checked: IsoDate,
	entries: v.array(
		v.strictObject({
			operator: Text,
			/** Only for sites in this country; omit when the website is the operator's global one. */
			country: v.optional(CountryCode),
			website: WebUrl,
			source: WebUrl,
			accessed: IsoDate
		})
	)
});
export type OperatorWebsites = v.InferOutput<typeof OperatorWebsitesSchema>;

/** `data/osm-rejected.json`: OpenStreetMap elements reviewed as something other than a data center. */
export const OsmRejectedSchema = v.strictObject({
	checked: IsoDate,
	entries: v.array(
		v.strictObject({
			ref: v.pipe(v.string(), v.regex(/^osm:(node|way|relation)\/\d+$/)),
			reason: Text
		})
	)
});
export type OsmRejected = v.InferOutput<typeof OsmRejectedSchema>;

/**
 * `data/directories/<file>.json`: one commercial directory's listings, pulled by
 * scripts/directories. Its name is the source of every `refs` entry there.
 */
export const DirectoryFileSchema = v.strictObject({
	source: WebUrl,
	accessed: IsoDate,
	entries: v.array(
		v.strictObject({
			key: v.pipe(v.string(), v.regex(/^[a-z0-9][a-z0-9/_-]*$/)),
			/** Page of this listing in the directory. */
			url: WebUrl,
			name: Text,
			operator: v.optional(Text),
			address: v.optional(Text),
			city: v.optional(Text),
			country: CountryCode,
			position: LonLat,
			website: v.optional(WebUrl),
			status: v.optional(v.picklist(STATUSES)),
			description: v.optional(Text),
			yearBuilt: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1800), v.maxValue(2100))),
			pue: v.optional(v.pipe(v.number(), v.gtValue(0), v.maxValue(10))),
			utility: v.optional(Text),
			lotSize: v.optional(Text),
			networks: v.optional(Count),
			carriers: v.optional(Count),
			ixs: v.optional(Count),
			photos: v.optional(v.array(PhotoSource)),
			capacityMw: v.optional(v.pipe(v.number(), v.gtValue(0))),
			tier: v.optional(Text),
			technicalSpace: v.optional(Text),
			certifications: v.optional(v.array(Text)),
			connectivity: v.optional(v.array(Text)),
			technical: v.optional(v.array(Text)),
			sustainability: v.optional(v.array(Text)),
			conveniences: v.optional(v.array(Text)),
			security: v.optional(v.array(Text)),
			datasheet: v.optional(WebUrl),
			/** Position quality, where the directory itself does not give coordinates. */
			precision: v.optional(v.picklist(PRECISIONS)),
			/** Where the coordinates come from, when not the listing's own page. */
			positionSource: v.optional(WebUrl)
		})
	)
});
export type DirectoryFile = v.InferOutput<typeof DirectoryFileSchema>;

const KEY_FACTS = {
	capacityMw: v.optional(v.pipe(v.number(), v.gtValue(0))),
	pue: v.optional(v.pipe(v.number(), v.gtValue(1), v.maxValue(10))),
	tier: v.optional(Text),
	yearBuilt: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1800), v.maxValue(2100))),
	technicalSpace: v.optional(Text)
};

/**
 * `data/directory-facts.json`: facts a listing states in its text but not in a field of its own.
 * `quote` is the passage that states them. A fact counts only while the listing still has it.
 */
export const DirectoryFactsSchema = v.array(
	v.strictObject({ ref: Ref, quote: Text, ...KEY_FACTS })
);
export type DirectoryFacts = v.InferOutput<typeof DirectoryFactsSchema>;

/**
 * `data/site-facts.json`: facts about one site from a page about many, such as a public register,
 * a filing or a list of an operator's sites. `evidence` is the passage or table row.
 */
export const SiteFactsSchema = v.array(
	v.strictObject({
		ref: Ref,
		source: WebUrl,
		accessed: IsoDate,
		evidence: Text,
		description: v.optional(Text),
		certifications: v.optional(v.array(Text)),
		datasheet: v.optional(WebUrl),
		...KEY_FACTS
	})
);
export type SiteFacts = v.InferOutput<typeof SiteFactsSchema>;

/**
 * `data/logos.json` and `data/logos-baxtel.json`: operator logos from the provider directories,
 * mirrored under `/logos/` by scripts/directories/logo-masks.mjs. `path` is the monochrome copy
 * the site shows, `color` the same mark in its original colours, `logo` the original file.
 */
export const LogoFileSchema = v.strictObject({
	source: WebUrl,
	accessed: IsoDate,
	entries: v.array(
		v.strictObject({
			key: Slug,
			name: Text,
			/** Page of the provider in the directory. */
			page: WebUrl,
			logo: WebUrl,
			path: LogoPath,
			/** The same mark in its original colours, on a transparent ground. */
			color: v.optional(LogoPath)
		})
	)
});
export type LogoFile = v.InferOutput<typeof LogoFileSchema>;

/** `static/data/logos.json`: operator name to logo and the page that credits it. */
export const LogosSchema = v.record(
	v.string(),
	v.strictObject({
		path: LogoPath,
		source: WebUrl
	})
);
export type Logos = v.InferOutput<typeof LogosSchema>;

/** `data/curated/<file>.json`: facts operators publish themselves. */
export const CuratedFileSchema = v.strictObject({
	operator: Text,
	entries: v.array(
		v.strictObject({
			/** Unique and stable within the file. */
			key: Slug,
			/** Directory listings a person found to be this site although their names disagree. */
			same: v.optional(v.array(Ref)),
			kind: v.picklist(KINDS),
			name: Text,
			address: v.optional(Text),
			city: v.optional(Text),
			country: CountryCode,
			status: v.picklist(STATUSES),
			capacityMw: v.optional(v.pipe(v.number(), v.gtValue(0))),
			/** Published apart from the list of sites, so it has a source of its own. */
			pue: v.optional(
				v.strictObject({
					value: v.pipe(v.number(), v.gtValue(1), v.maxValue(10)),
					source: WebUrl,
					accessed: IsoDate
				})
			),
			website: v.optional(WebUrl),
			precision: v.picklist(PRECISIONS),
			position: LonLat,
			/** Where the coordinates come from. */
			positionSource: WebUrl,
			/** Where every other fact in this entry comes from. */
			source: WebUrl,
			accessed: IsoDate
		})
	)
});
export type CuratedFile = v.InferOutput<typeof CuratedFileSchema>;

/** Extra facts read on an operator's own site, keyed by the site's website URL. */
export const OperatorDetailsSchema = v.array(
	v.strictObject({
		website: WebUrl,
		source: WebUrl,
		accessed: IsoDate,
		capacityMw: v.optional(v.pipe(v.number(), v.gtValue(0))),
		pue: v.optional(v.pipe(v.number(), v.gtValue(0), v.maxValue(10))),
		yearBuilt: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1800), v.maxValue(2100))),
		tier: v.optional(Text),
		technicalSpace: v.optional(Text),
		lotSize: v.optional(Text),
		description: v.optional(Text),
		certifications: v.optional(v.array(Text)),
		security: v.optional(v.array(Text)),
		technical: v.optional(v.array(Text)),
		photos: v.optional(v.array(WebUrl)),
		datasheet: v.optional(WebUrl)
	})
);
export type OperatorDetails = v.InferOutput<typeof OperatorDetailsSchema>;
export type OperatorDetail = OperatorDetails[number];

/** One geocoder's answer for a site's address. */
const LocationCheck = v.strictObject({
	source: v.picklist(['census', 'ban', 'postcodes', 'arcgis', 'nominatim', 'google']),
	url: WebUrl,
	accessed: IsoDate,
	matched: v.boolean(),
	level: v.picklist(['address', 'postcode', 'city']),
	position: v.optional(LonLat),
	label: v.optional(Text),
	score: v.optional(v.number()),
	distanceM: v.optional(v.pipe(v.number(), v.minValue(0)))
});

/**
 * `data/location-checks.json`: independent geocoders checked against a site's address and
 * coordinates. A correction is only present when two independent address-level sources agree.
 */
export const LocationCheckFileSchema = v.strictObject({
	generated: IsoDate,
	entries: v.array(
		v.strictObject({
			id: Id,
			address: Text,
			position: LonLat,
			precision: v.picklist(PRECISIONS),
			locationSource: WebUrl,
			verdict: v.picklist(['confirmed', 'corrected', 'mismatch', 'unverified']),
			checks: v.array(LocationCheck),
			correction: v.optional(
				v.strictObject({
					position: LonLat,
					precision: v.picklist(PRECISIONS),
					source: WebUrl,
					accessed: IsoDate
				})
			)
		})
	)
});
export type LocationCheckFile = v.InferOutput<typeof LocationCheckFileSchema>;
export type LocationCheckEntry = LocationCheckFile['entries'][number];

/** `data/datasheets.json`: offline copies of datasheet PDFs linked from the dataset. */
export const DatasheetArchiveSchema = v.strictObject({
	generated: IsoDate,
	entries: v.array(
		v.strictObject({
			url: WebUrl,
			status: v.picklist(['downloaded', 'not-pdf', 'skipped', 'error']),
			resolvedUrl: v.optional(WebUrl),
			file: v.optional(v.pipe(v.string(), v.regex(/^\/datasheets\/[a-z0-9][a-z0-9._-]*\.pdf$/))),
			bytes: v.optional(Count),
			sha256: v.optional(v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/))),
			contentType: v.optional(Text),
			accessed: IsoDate,
			error: v.optional(Text)
		})
	)
});
export type DatasheetArchive = v.InferOutput<typeof DatasheetArchiveSchema>;
