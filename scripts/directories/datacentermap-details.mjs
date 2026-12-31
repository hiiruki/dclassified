// Applies the cached Data Center Map profile pages to data/directories/datacentermap.json.
// The profile crawl lives in pipeline/.cache/directories/datacentermap-details.jsonl.
// Run by hand: node scripts/directories/datacentermap-details.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dcmArea, dcmLotSize, dcmStatus } from './datacentermap-shared.mjs';

const SNAP = 'data/directories/datacentermap.json';
const DETAILS = 'pipeline/.cache/directories/datacentermap-details.jsonl';
if (!existsSync(DETAILS)) throw new Error(`Missing ${DETAILS}`);
const snapshot = JSON.parse(readFileSync(SNAP, 'utf8'));
const details = new Map();
for (const line of readFileSync(DETAILS, 'utf8').split('\n')) {
	if (!line) continue;
	try {
		const dc = JSON.parse(line).props?.dc;
		if (dc?.id !== undefined) details.set(String(dc.id), dc);
	} catch {}
}

const clean = (s) =>
	typeof s === 'string'
		? s
				.normalize('NFC')
				.replace(/[\p{Cc}\s]+/gu, ' ')
				.trim()
		: '';
const num = (v) => {
	if (v === null || v === undefined || v === '') return undefined;
	const n = Number(String(v).replace(/,/g, ''));
	return Number.isFinite(n) && n > 0 ? n : undefined;
};
const has = (v) =>
	v === true ||
	v === 1 ||
	v === '1' ||
	(typeof v === 'string' && v.trim() && !/^(no|false|none|n\/a|0)$/i.test(v.trim()));
const unique = (items) => [...new Set(items.filter(Boolean))];
const addIf = (list, value) => {
	if (value && !list.includes(value)) list.push(value);
};

const STANDARDS = {
	breeam: 'BREEAM',
	diacap: 'DIACAP',
	ehnac: 'EHNAC',
	en50600: 'EN 50600',
	fedramp: 'FedRAMP',
	fips140: 'FIPS 140',
	fisma: 'FISMA',
	hipaa: 'HIPAA',
	hitech: 'HITECH',
	isae3402: 'ISAE 3402',
	iso14001: 'ISO 14001',
	iso22301: 'ISO 22301',
	iso27001: 'ISO 27001',
	iso45001: 'ISO 45001',
	iso50001: 'ISO 50001',
	iso7017: 'ISO/IEC 27017',
	iso7018: 'ISO/IEC 27018',
	iso9001: 'ISO 9001',
	nist80053: 'NIST SP 800-53',
	pci: 'PCI DSS',
	privacyshield: 'Privacy Shield',
	sas70: 'SAS 70',
	soc1: 'SOC 1',
	soc2: 'SOC 2',
	soc3: 'SOC 3',
	sox: 'SOX',
	ssae16: 'SSAE 16',
	ssae18: 'SSAE 18',
	usgbc_leed: 'USGBC LEED'
};
const AMENITIES = {
	meetmeroom: 'Meeting room',
	conferenceroom: 'Conference room',
	officespace: 'Office space',
	wifi: 'Wi-Fi',
	loadingbay: 'Loading bay',
	breakroom: 'Breakroom',
	crashcarts: 'Crash carts',
	loanertools: 'Loaner tools'
};
const TIERS = ['', 'Tier I', 'Tier II', 'Tier III', 'Tier IV'];

let capacity = 0;
let pueCount = 0;
let yearCount = 0;
let tierCount = 0;
let certCount = 0;
let technicalCount = 0;
let convenienceCount = 0;
let securityCount = 0;
let descriptionCount = 0;
let lotSizeCount = 0;
let skipped = 0;
const entries = [];
for (const entry of snapshot.entries) {
	const dc = details.get(entry.key);
	if (!dc) {
		entries.push(entry);
		continue;
	}
	const status = dcmStatus(dc.stage);
	if (status === null) {
		skipped++;
		continue;
	}
	if (status && status !== 'operating') entry.status = status;
	else delete entry.status;
	const lotSize = dcmLotSize(dc);
	if (lotSize) {
		entry.lotSize = lotSize;
		lotSizeCount++;
	} else delete entry.lotSize;
	const cap =
		num(dc.meta_capacity?.mw_builtout) ??
		num(dc.meta_capacity?.mw_live) ??
		num(dc.meta_power?.totalmw) ??
		num(dc.meta_capacity?.mw_underconstruction) ??
		num(dc.meta_capacity?.mw_pipeline) ??
		num(dc.meta_capacity?.mw_planned);
	if (cap) {
		entry.capacityMw = Number(cap.toFixed(2));
		capacity++;
	}
	const pue = num(dc.meta_power?.pue);
	if (pue && pue <= 10) {
		entry.pue = pue;
		pueCount++;
	}
	const yearText = String(dc.meta_building?.year_operational ?? '');
	if (/^(19|20)\d{2}$/.test(yearText)) {
		entry.yearBuilt = Number(yearText);
		yearCount++;
	}
	const tierRaw = dc.meta_standards?.tier_certified ?? dc.meta_standards?.tier_designed;
	const tierNumber = Number(tierRaw);
	if (tierNumber >= 1 && tierNumber <= 4) {
		entry.tier = TIERS[tierNumber];
		tierCount++;
	}
	const certifications = [];
	for (const [key, label] of Object.entries(STANDARDS)) {
		if (has(dc.meta_standards?.[key])) addIf(certifications, label);
	}
	if (certifications.length) {
		entry.certifications = certifications;
		certCount++;
	}
	const technical = [];
	const power = dc.meta_power ?? {};
	const building = dc.meta_building ?? {};
	if (clean(power.cooling_text)) addIf(technical, `Cooling: ${clean(power.cooling_text)}`);
	else if (has(power.cooling_redundancy))
		addIf(technical, `Cooling redundancy: ${clean(power.cooling_redundancy)}`);
	if (clean(power.ups_text)) addIf(technical, `UPS: ${clean(power.ups_text)}`);
	else if (has(power.ups_redundancy))
		addIf(technical, `UPS redundancy: ${clean(power.ups_redundancy)}`);
	if (clean(power.standby_text)) addIf(technical, `Standby: ${clean(power.standby_text)}`);
	else if (has(power.standby_redundancy))
		addIf(technical, `Standby redundancy: ${clean(power.standby_redundancy)}`);
	if (has(power.kw_rack)) addIf(technical, `Rack density: ${clean(power.kw_rack)} kW/rack`);
	if (has(power.billing)) addIf(technical, `Power billing: ${clean(power.billing)}`);
	if (clean(building.floor_type)) addIf(technical, `Floor type: ${clean(building.floor_type)}`);
	if (clean(building.construction))
		addIf(technical, `Construction: ${clean(building.construction)}`);
	if (clean(building.tenancy_text)) addIf(technical, `Tenancy: ${clean(building.tenancy_text)}`);
	if (has(building.floors)) addIf(technical, `Floors: ${clean(building.floors)}`);
	if (has(building.floor_load)) addIf(technical, `Floor load: ${clean(building.floor_load)}`);
	if (has(building.ceiling_height))
		addIf(technical, `Ceiling height: ${clean(building.ceiling_height)}`);
	if (has(building.rooftop_access)) addIf(technical, 'Rooftop access');
	if (has(building.expandable)) addIf(technical, 'Expandable');
	for (const [key, label] of [
		['footprint_building', 'Building footprint'],
		['area_building', 'Building area'],
		['area_whitespace', 'Whitespace area']
	]) {
		const area = dcmArea(building[key], dc.metaunits);
		if (area) addIf(technical, `${label}: ${area}`);
	}
	if (clean(building.year_upgraded))
		addIf(technical, `Year upgraded: ${clean(building.year_upgraded)}`);
	if (has(power.wue)) addIf(technical, `WUE: ${clean(String(power.wue))}`);
	if (technical.length) {
		entry.technical = technical;
		technicalCount++;
	}
	const conveniences = [];
	for (const [key, label] of Object.entries(AMENITIES)) {
		if (has(dc.meta_amenities?.[key])) addIf(conveniences, label);
	}
	if (has(dc.meta_amenities?.parking_text))
		addIf(conveniences, `Parking: ${clean(dc.meta_amenities.parking_text)}`);
	if (conveniences.length) {
		entry.conveniences = conveniences;
		convenienceCount++;
	}
	const sustainability = [];
	if (has(power.renewable)) addIf(sustainability, `Renewable energy: ${clean(power.renewable)}`);
	if (sustainability.length) entry.sustainability = sustainability;
	const sec = dc.meta_security;
	const security = [];
	if (sec && typeof sec === 'object') {
		if (has(sec.cctv)) security.push('CCTV');
		if (has(sec.staff))
			security.push(
				typeof sec.staff === 'string' && sec.staff.length > 1
					? `Staff: ${clean(sec.staff)}`
					: 'On-site staff'
			);
		if (has(sec.guards))
			security.push(
				typeof sec.guards === 'string' && sec.guards.length > 1
					? `Guards: ${clean(sec.guards)}`
					: 'Guards'
			);
		if (has(sec.keycard)) security.push('Keycard access');
		if (has(sec.biometric)) security.push('Biometric access');
		if (has(sec.mantrap)) security.push('Mantrap');
		if (has(sec.controlled_perimeter)) security.push('Controlled perimeter');
		if (has(sec.firesupression) || clean(sec.firesupression_text)) {
			security.push(
				clean(sec.firesupression_text)
					? `Fire suppression: ${clean(sec.firesupression_text)}`
					: 'Fire suppression'
			);
		}
	}
	if (security.length) {
		entry.security = unique([...(entry.security ?? []), ...security]);
		securityCount++;
	}
	const description = clean(dc.description);
	if (description && description.length > (entry.description?.length ?? 0)) {
		entry.description = description;
		descriptionCount++;
	}
	entries.push(entry);
}
snapshot.entries = entries;
writeFileSync(SNAP, `${JSON.stringify(snapshot)}\n`);
console.log({
	entries: snapshot.entries.length,
	matched: snapshot.entries.filter((e) => details.has(e.key)).length,
	skipped,
	capacity,
	lotSize: lotSizeCount,
	pue: pueCount,
	yearBuilt: yearCount,
	tier: tierCount,
	certifications: certCount,
	technical: technicalCount,
	conveniences: convenienceCount,
	security: securityCount,
	description: descriptionCount
});
