import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';

/**
 * Reads facility pages on operators' own sites and writes the facts those pages publish
 * to data/operator-details.json. Only sites whose page URL is unique in the dataset are
 * enriched; existing values are never replaced by the pipeline.
 */
const ROOT = new URL('../', import.meta.url);
const DETAILS = new URL('static/data/details/', ROOT);
const OUT = new URL('data/operator-details.json', ROOT);
const CACHE = new URL('pipeline/.cache/operator-pages/', ROOT);

const TODAY = new Date().toISOString().slice(0, 10);
const UA =
	'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const FIELDS = [
	'capacityMw',
	'pue',
	'yearBuilt',
	'tier',
	'technicalSpace',
	'lotSize',
	'description',
	'certifications',
	'security',
	'datasheet'
];

const EXTRA_HOSTS = new Set([
	'equinix.com',
	'qtsdatacenters.com',
	'vantage-dc.com',
	'databank.com',
	'flexential.com',
	'stackinfra.com',
	'ironmountain.com',
	'h5datacenters.com',
	'nlighten.com',
	'sttgdc.com',
	'sttelemediagdc.com',
	'ascenty.com',
	'centersquaredc.com',
	'aligneddc.com',
	'colocationamerica.com',
	'nextdc.com',
	'tierpoint.com',
	'sifytechnologies.com',
	'ishantechnologies.com',
	'biznetnetworks.com',
	'365datacenters.com',
	'cdc.com',
	'csquare.com',
	'q.com',
	'services.global.ntt',
	'datacenter.hello.global.ntt',
	'nttdata.com',
	'dartpoints.com',
	'datacenterunited.com',
	'ciriontechnologies.com',
	't5datacenters.com',
	'nordavind.com',
	'netrality.com',
	'templus.com',
	'dc2scale.fr',
	'vaultica.com',
	'eurofiber.com',
	'virtusdatacentres.com',
	'sungardas.com',
	'eleadatacenters.com',
	'phoenixnap.com',
	'globalswitch.com',
	'streamdatacenters.com',
	'biznetdatacenter.com',
	'kiodatacenters.com',
	'kolodc.com',
	'noris.de',
	'telehouse.net',
	'dcblox.com',
	'webwerks.in',
	'centrilogic.com',
	'colocrossing.com',
	'smartdc.net',
	'kt-idc.com',
	'digitaledgedc.com',
	'atlasedge.com',
	'rackhouse.com',
	'atman.pl',
	'isolutions.cmi.chinamobile.com',
	'idc.hinet.net',
	'equinix.co.uk',
	'equinix.com.au',
	'avaloncampus.it',
	'ix.nixi.in',
	'itenos.de',
	'cogentco.com',
	'cloudhq.com',
	'hostdime.com',
	'macquariedatacentres.com',
	'colocationnorthwest.com',
	'luxconnect.lu',
	'ixcellerate.com',
	'telxius.com',
	'digitalrealty.co.uk',
	'digitalrealty.fr',
	'capitaland-ascendasreit.com',
	'capitaland.com',
	'ark-d-c.com',
	'etixeverywhere.com',
	'airtrunk.com',
	'masterdc.com',
	'wingu.africa',
	'metanethosting.com',
	'paratus.africa',
	'st.digital',
	'equinix.nl',
	'equinix.de',
	'firstlight.net',
	'sabeydatacenters.com',
	'elementcritical.com',
	'datafoundry.com',
	'edgecore.com',
	'datahouse.ru',
	'princetondg.com',
	'redcentricplc.com',
	'exainfra.net',
	'aptum.com',
	'dcstar.be',
	'digi-co.com.au',
	'fujitsu.com',
	'edgecentres.com',
	'nxtra.in',
	'opcore.com',
	'serverfarmllc.com',
	'31173.se',
	'compassdatacenters.com'
]);
const SKIP_HOSTS = new Set([
	'datacenters.google',
	'aws.amazon.com',
	'aws.eu',
	'awslabs.amazon.science',
	'exoscale.com',
	'datacentermap.com',
	'baxtel.com',
	'peeringdb.com',
	'datacenters.com',
	'cloudscene.com',
	'web.archive.org',
	'wikipedia.org',
	'linkedin.com',
	'facebook.com',
	'twitter.com',
	'x.com',
	'youtube.com',
	'instagram.com',
	'ix.br'
]);
const ROBOTS = new URL('pipeline/.cache/operator-pages/robots/', ROOT);
const robotsCache = new Map();

function parseRobots(text) {
	const rules = [];
	let agents = [];
	let applies = false;
	let expectingAgent = false;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.replace(/#.*/, '').trim();
		if (!line) continue;
		const separator = line.indexOf(':');
		if (separator < 0) continue;
		const key = line.slice(0, separator).trim().toLowerCase();
		const value = line.slice(separator + 1).trim();
		if (key === 'user-agent') {
			if (!expectingAgent) {
				agents = [];
				expectingAgent = true;
			}
			agents.push(value.toLowerCase());
			applies = agents.some((agent) => agent === '*');
		} else {
			expectingAgent = false;
			if (!applies || (key !== 'allow' && key !== 'disallow')) continue;
			if (value) rules.push({ allow: key === 'allow', path: value });
		}
	}
	return rules;
}

function allowedByRobots(rules, pathname) {
	let best;
	for (const rule of rules) {
		const prefix = rule.path.replace(/\*+$/, '');
		if (!pathname.startsWith(prefix)) continue;
		if (!best || prefix.length > best.prefix.length) best = { ...rule, prefix };
	}
	if (!best) return true;
	if (!best.allow) {
		const alternative = rules.find(
			(rule) => rule.allow && rule.path.replace(/\*+$/, '') === best.prefix
		);
		return Boolean(alternative);
	}
	return true;
}

async function robotsFor(origin) {
	if (robotsCache.has(origin)) return robotsCache.get(origin);
	const promise = (async () => {
		const url = `${origin}/robots.txt`;
		const key = createHash('sha1').update(url).digest('hex');
		const cachePath = new URL(`${key}.txt`, ROBOTS);
		const metaPath = new URL(`${key}.json`, ROBOTS);
		let meta;
		if (existsSync(metaPath) && existsSync(cachePath)) {
			meta = JSON.parse(await readFile(metaPath, 'utf8'));
		} else {
			meta = { url, fetched: TODAY, status: 0 };
			try {
				const response = await fetch(url, {
					headers: { 'user-agent': UA, accept: 'text/plain' },
					redirect: 'follow',
					signal: AbortSignal.timeout(15000)
				});
				meta.status = response.status;
				if (response.ok) {
					const text = await response.text();
					await writeFile(cachePath, text);
					meta.length = text.length;
				}
			} catch (error) {
				meta.error = String(error?.name ?? error).slice(0, 80);
			}
			await mkdir(ROBOTS, { recursive: true });
			await writeFile(metaPath, JSON.stringify(meta));
		}
		if (meta.status === 401 || meta.status === 403) return { disallowAll: true, rules: [] };
		if (!meta.status || meta.status < 200 || meta.status >= 300) {
			return { disallowAll: false, rules: [] };
		}
		const text = await readFile(cachePath, 'utf8');
		return { disallowAll: false, rules: parseRobots(text) };
	})();
	robotsCache.set(origin, promise);
	return promise;
}

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => {
	const index = args.indexOf(name);
	return index >= 0 ? args[index + 1] : undefined;
};
const force = flag('--force');
const rebuild = flag('--rebuild');
const prune = flag('--prune');
const dryRun = flag('--dry-run');
const respectRobots = flag('--respect-robots');
const retryFailed = flag('--retry-failed');
const onlyHost = value('--host');
const limit = value('--limit') ? Number(value('--limit')) : Infinity;
const concurrency = Math.max(1, Number(value('--workers') ?? 6));

const ENTITIES = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
	rsquo: '’',
	lsquo: '‘',
	ldquo: '“',
	rdquo: '”',
	ndash: '–',
	mdash: '—',
	hellip: '…',
	reg: '®',
	copy: '©',
	trade: '™',
	eacute: 'é',
	egrave: 'è',
	uuml: 'ü',
	ouml: 'ö',
	auml: 'ä',
	szlig: 'ß',
	ccedil: 'ç',
	oacute: 'ó',
	iacute: 'í',
	aacute: 'á',
	ntilde: 'ñ'
};

function decode(text) {
	return String(text)
		.replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
		.replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
		.replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
}

function clean(text) {
	return decode(String(text).replace(/<[^>]*>/g, ' '))
		.replace(/\s+/g, ' ')
		.trim();
}

function number(text) {
	const match = String(text)
		.replace(/,/g, '')
		.match(/-?\d+(?:\.\d+)?/);
	return match ? Number(match[0]) : undefined;
}

function decimalNumber(text) {
	let value = String(text).replace(/\s+/g, '');
	if (value.includes(',') && value.includes('.')) {
		if (value.lastIndexOf(',') > value.lastIndexOf('.')) {
			value = value.replace(/\./g, '').replace(',', '.');
		} else {
			value = value.replace(/,/g, '');
		}
	} else if (value.includes(',')) {
		const parts = value.split(',');
		value =
			parts.length === 2 && parts[1].length <= 2
				? `${parts[0]}.${parts[1]}`
				: value.replace(/,/g, '');
	}
	return Number(value);
}

function parseCapacity(value) {
	const text = String(value).trim();
	const match = text.match(/(\d[\d,.]*)\s*(MW|kW|megawatts?|kilowatts?)\b/i);
	if (!match) {
		const raw = number(text);
		if (raw === undefined) return undefined;
		return raw > 5000 ? raw / 1000 : raw;
	}
	let amount = decimalNumber(match[1]);
	if (!Number.isFinite(amount)) return undefined;
	if (/^k/i.test(match[2])) amount /= 1000;
	amount = Math.round(amount * 1000) / 1000;
	return amount >= 0.05 && amount <= 1000 ? amount : undefined;
}

function clipDescription(text, max = 900) {
	if (text.length <= max) return text;
	const cut = text.slice(0, max);
	const space = cut.lastIndexOf(' ');
	return `${(space > max * 0.7 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function parsePue(value) {
	const match = String(value).match(/\b(\d(?:[.,]\d+)?)\b/);
	if (!match) return undefined;
	const pue = Number(match[1].replace(',', '.'));
	return pue >= 1 && pue <= 5 ? pue : undefined;
}

function parseYear(value) {
	const match = String(value).match(/\b(19\d{2}|20\d{2})\b/);
	if (!match) return undefined;
	const year = Number(match[1]);
	return year >= 1800 && year <= new Date().getFullYear() ? year : undefined;
}

function normalizeTier(value) {
	const match = String(value).match(/\bTier\s*(IV|III|II|I|[1-4])\b/i);
	if (!match) return undefined;
	const roman = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV' };
	const level = roman[match[1]] ?? match[1].toUpperCase();
	return `Tier ${level}`;
}

function uniqueStrings(values) {
	return [...new Set(values.map((value) => clean(value)).filter(Boolean))];
}

const CERTS = [
	[/ISO\s*\/?\s*(?:IEC\s*)?27001\b/i, 'ISO 27001'],
	[/ISO\s*\/?\s*(?:IEC\s*)?27017\b/i, 'ISO 27017'],
	[/ISO\s*\/?\s*(?:IEC\s*)?27018\b/i, 'ISO 27018'],
	[/ISO\s*(?:IEC\s*)?50001\b/i, 'ISO 50001'],
	[/ISO\s*(?:IEC\s*)?14001\b/i, 'ISO 14001'],
	[/ISO\s*(?:IEC\s*)?9001\b/i, 'ISO 9001'],
	[/ISO\s*(?:IEC\s*)?22301\b/i, 'ISO 22301'],
	[/SOC\s*1(?:\s*Type\s*[12])?/i, 'SOC 1'],
	[/SOC\s*2(?:\s*Type\s*[12])?/i, 'SOC 2'],
	[/SOC\s*3\b/i, 'SOC 3'],
	[/PCI[\s-]*DSS/i, 'PCI-DSS'],
	[/HIPAA/i, 'HIPAA'],
	[/HITRUST/i, 'HITRUST'],
	[/FedRAMP/i, 'FedRAMP'],
	[/FISMA/i, 'FISMA'],
	[/\bCJIS\b/i, 'CJIS'],
	[/\bITAR\b/i, 'ITAR'],
	[/NIST\s*(?:SP\s*)?800-53/i, 'NIST 800-53'],
	[/NIST\s*(?:SP\s*)?800-171/i, 'NIST 800-171'],
	[/SSAE\s*18/i, 'SSAE 18'],
	[/ISAE\s*3402/i, 'ISAE 3402'],
	[/TIA-942/i, 'TIA-942'],
	[/LEED\s+(?:Gold|Silver|Platinum|Certified)/i, (m) => `LEED ${m[0].split(/\s+/)[1]}`],
	[/LEED\b/i, 'LEED'],
	[/ENERGY\s+STAR/i, 'Energy Star'],
	[/BREEAM(?:\s+(?:Outstanding|Excellent|Very Good|Good))?/i, 'BREEAM']
];

function findCertifications(text) {
	const found = [];
	for (const [pattern, label] of CERTS) {
		const match = text.match(pattern);
		if (match) found.push(typeof label === 'function' ? label(match) : label);
	}
	const unique = [...new Set(found)];
	return unique.filter(
		(cert) => cert !== 'LEED' || !unique.some((other) => other.startsWith('LEED '))
	);
}

function parseFormats(text) {
	return String(text)
		.replace(/\s+/g, ' ')
		.replace(
			/\b(\d{1,3}(?:\.\d{3})+)\s*(m²|m2|sq\.?\s*m\.?|sqm)/gi,
			(_, amount, unit) => `${amount.replaceAll('.', ',')} ${unit}`
		)
		.trim();
}

function findTechnicalSpace(text) {
	const patterns = [
		/\b(?:technical\s+(?:space|area)|white\s*space|whitespace|data\s+hall\s+space|colocation\s+space|raised\s+floor|IT\s+space|computer\s+room)\b[^.\n]{0,40}?(\d[\d,.]*\s*(?:sq\.?\s*ft|sq\.?\s*m\.?|square\s+feet|square\s+met(?:er|re)s?|m²|m2|ft²))/i,
		/(\d[\d,.]*\s*(?:sq\.?\s*ft|sq\.?\s*m\.?|square\s+feet|square\s+met(?:er|re)s?|m²|m2|ft²))[^.\n]{0,40}?\b(?:technical\s+(?:space|area)|white\s*space|whitespace|data\s+hall\s+space|colocation\s+space|raised\s+floor|IT\s+space)\b/i
	];
	for (const pattern of patterns) {
		const match = text.match(pattern);
		if (match) return parseFormats(match[1]);
	}
	return undefined;
}

function findLotSize(text) {
	const match = text.match(
		/\b(?:lot\s+size|site\s+area|land\s+area|plot\s+area|total\s+site\s+area)\b[^.\n]{0,30}?(\d[\d,.]*\s*(?:acres?|hectares?|ha|sq\.?\s*ft|sq\.?\s*m\.?|square\s+feet|square\s+met(?:er|re)s?|m²|m2|ft²))/i
	);
	return match ? parseFormats(match[1]) : undefined;
}

const CAPACITY_REJECT =
	/\b(?:up to|planned|future|potential|target|expansion|expanding|expandable|maximum|max\.?|could|will|phase|path to power|line-of-sight|opportunity to scale|substation|interconnection|generator|solar|battery|cooling)\b/i;
const CAPACITY_AGGREGATE =
	/\b(?:all locations|total data centers|across (?:our|the)|globally|worldwide|portfolio|our (?:global )?network)\b/i;

function findCapacity(text) {
	const patterns = [
		/\b(?:(?:total|installed|site|power|IT|electrical|critical|gross|net|data\s+center|facility|colocation)\s+){0,3}(?:capacity|load)\s*(?:of|:|is|at|=|-|–)?\s*(\d[\d,.]*)\s*(MW|kW|megawatts?|kilowatts?)\b/gi,
		/\bPower\s*(?:capacity)?\s*(?::|=|-|–)?\s*(\d[\d,.]*)\s*(MW|kW|megawatts?|kilowatts?)\b/gi,
		/(\d[\d,.]*)\s*(MW|kW|megawatts?|kilowatts?)\s+(?:of\s+)?(?:(?:total|installed|site|power|IT|electrical|critical|gross|net|data\s+center|facility|colocation|delivered)\s+){0,3}(?:capacity|load|power)\b/gi,
		/\b(?:delivers?|delivering|provides?|providing|offers?|offering|features?|featuring)\s+(\d[\d,.]*)\s*(MW|kW|megawatts?|kilowatts?)\s+(?:of\s+)?(?:(?:total|installed|site|IT|electrical|critical|gross|net|data\s+center|facility|colocation|delivered)\s+){0,2}(?:capacity|load|power)\b/gi
	];
	const found = new Set();
	for (const pattern of patterns) {
		for (const match of text.matchAll(pattern)) {
			const index = match.index ?? 0;
			const before = text.slice(Math.max(0, index - 45), index);
			const after = text.slice(index + match[0].length, index + match[0].length + 22);
			if (CAPACITY_REJECT.test(before + ' ' + after)) continue;
			const wide =
				text.slice(Math.max(0, index - 100), index) +
				' ' +
				text.slice(index + match[0].length, index + match[0].length + 85);
			if (CAPACITY_AGGREGATE.test(wide)) continue;
			const mw = parseCapacity(`${match[1]} ${match[2]}`);
			if (mw !== undefined) found.add(mw);
		}
	}
	return found.size === 1 ? [...found][0] : undefined;
}

const PUE_REJECT =
	/\b(?:target|goal|aim|aims|potential|planned|projected|up to|less than|under|below|approach)\b/i;

function findPue(text) {
	const found = new Set();
	const patterns = [
		/\bPUE\b\s*(?::|=|is|of|at|-|–)\s*(\d(?:[.,]\d+)?)\b/gi,
		/(\d(?:[.,]\d+)?)\s*(?:average|design|annual|operating|rated)?\s*PUE\b/gi,
		/\bpower\s+usage\s+effectiveness\b\s*(?::|=|is|of|at)?\s*(\d(?:[.,]\d+)?)/gi
	];
	for (const pattern of patterns) {
		for (const match of text.matchAll(pattern)) {
			const index = match.index ?? 0;
			const context = text.slice(Math.max(0, index - 50), index + match[0].length + 35);
			if (PUE_REJECT.test(context)) continue;
			const pue = parsePue(match[1]);
			if (pue !== undefined && pue <= 3.5) found.add(pue);
		}
	}
	return found.size === 1 ? [...found][0] : undefined;
}

function findYear(text) {
	for (const pattern of [
		/\b(?:opened|opening|built|completed|commissioned|launched|operational\s+since|in\s+operation\s+since|go-live|went\s+live|year\s+built|year\s+opened)\b[^.\n]{0,25}\b(19\d{2}|20\d{2})\b/gi,
		/\b(19\d{2}|20\d{2})\b[^.\n]{0,15}\b(?:opened|built|completed|commissioned|launched)\b/gi
	]) {
		for (const match of text.matchAll(pattern)) {
			const before = text.slice(Math.max(0, (match.index ?? 0) - 30), match.index ?? 0);
			if (/\b(?:founded|established|company|headquarters|incorporated)\b/i.test(before)) continue;
			const year = parseYear(match[1]);
			if (year !== undefined) return year;
		}
	}
	return undefined;
}

function findTier(text) {
	const found = new Set();
	for (const match of text.matchAll(/\bTier\s*(IV|III|II|I|[1-4])\b/gi)) {
		const index = match.index ?? 0;
		const after = text.slice(index + match[0].length, index + match[0].length + 55);
		if (
			/\b(?:carriers?|networks?|providers?|suppliers?|isps?|connectivity|backbone|telcos?|markets?|operators?|cloud|partners?|blend|ecosystem|access|reach|peering|transit|wholesale)\b/i.test(
				after
			)
		) {
			continue;
		}
		const tier = normalizeTier(match[0]);
		if (tier) found.add(tier);
	}
	return found.size === 1 ? [...found][0] : undefined;
}

function addProperty(result, name, value) {
	const key = String(name ?? '').toLowerCase();
	const raw = Array.isArray(value) ? value.map(clean).join(', ') : clean(value ?? '');
	if (!raw) return;
	if (/pue|power\s+usage\s+effectiveness/.test(key)) {
		result.pue ??= parsePue(raw);
	} else if (
		/(?:technical\s+(?:space|area)|white\s*space|whitespace|data\s+hall\s+space|colocation\s+space|raised\s+floor|IT\s+space)/.test(
			key
		)
	) {
		result.technicalSpace ??= parseFormats(raw);
	} else if (/(?:lot\s+size|site\s+area|land\s+area|plot\s+area|total\s+site\s+area)/.test(key)) {
		result.lotSize ??= parseFormats(raw);
	} else if (
		/year\s*(?:built|opened|completed|commissioned)|opened|commissioned/.test(key) &&
		!/founded/.test(key)
	) {
		result.yearBuilt ??= parseYear(raw);
	} else if (/(?:tier|built\s+according|standard|rating)/.test(key)) {
		result.tier ??= normalizeTier(raw);
	} else if (/(?:capacity|power|electrical|megawatt)/.test(key)) {
		result.capacityMw ??= parseCapacity(raw);
	} else if (/certif/.test(key)) {
		const found = findCertifications(raw);
		const fallback =
			found.length > 0
				? found
				: raw.split(/\s*[,;]\s*/).filter((item) => item.length > 1 && item.length < 60);
		result.certifications = uniqueStrings([...(result.certifications ?? []), ...fallback]);
	} else if (/security/.test(key)) {
		if (!/^(?:true|false|yes|no|n\/a|none)$/i.test(raw) && raw.length >= 8) {
			result.security = uniqueStrings([...(result.security ?? []), raw]);
		}
	}
}

function inspectJsonLd(objects, result) {
	const seen = new Set();
	const visit = (node) => {
		if (!node || typeof node !== 'object' || seen.has(node)) return;
		seen.add(node);
		if (Array.isArray(node)) {
			for (const item of node) visit(item);
			return;
		}
		const type = Array.isArray(node['@type'])
			? node['@type'].join(' ')
			: String(node['@type'] ?? '');
		if (/DataCenter/i.test(type) && typeof node.description === 'string') {
			const description = clean(node.description);
			if (description.length >= 30) result.description ??= clipDescription(description);
		}
		if (node.name !== undefined && node.value !== undefined && node.value !== null) {
			addProperty(result, node.name, node.value);
		}
		for (const key of ['additionalProperty', 'amenityFeature']) {
			if (node[key]) visit(node[key]);
		}
		for (const [key, value] of Object.entries(node)) {
			if (key === 'additionalProperty' || key === 'amenityFeature') continue;
			if (value && typeof value === 'object') visit(value);
		}
	};
	for (const object of objects) visit(object);
}

function extractDigitalRealty(html, result) {
	const match = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
	if (!match) return;
	let data;
	try {
		data = JSON.parse(match[1]);
	} catch {
		return;
	}
	const value = (object, key) => {
		const raw = object?.[key];
		if (Array.isArray(raw)) {
			for (const item of raw) {
				if (item && typeof item === 'object' && item.value !== undefined) return item.value;
			}
			return raw[0];
		}
		return raw;
	};
	let site;
	const visit = (node) => {
		if (!node || typeof node !== 'object' || site) return;
		if (Array.isArray(node)) {
			for (const item of node) visit(item);
			return;
		}
		if (node.field_site_code_location) {
			site = node;
			return;
		}
		for (const item of Object.values(node)) visit(item);
	};
	visit(data);
	if (!site) return;

	const rawPower = value(site, 'field_utility_power_capacity');
	if (rawPower !== undefined && rawPower !== '') {
		const numeric = Number(String(rawPower).replace(/,/g, ''));
		if (Number.isFinite(numeric) && numeric > 0) {
			const mw = Math.round((numeric >= 100 ? numeric / 1000 : numeric) * 1000) / 1000;
			if (mw >= 0.05 && mw <= 2000) result.capacityMw ??= mw;
		}
	}
	const designPue = value(site, 'field_design_pue');
	if (designPue !== undefined && designPue !== '') result.pue ??= parsePue(designPue);

	const ft2 = Number(value(site, 'field_total_building_size_in_ft2'));
	const m2 = Number(value(site, 'field_total_building_size_in_m2'));
	if (Number.isFinite(ft2) && ft2 > 0) {
		result.technicalSpace ??=
			Number.isFinite(m2) && m2 > 0
				? `${Math.round(ft2).toLocaleString('en-US')} ft² (${Math.round(m2).toLocaleString('en-US')}m²)`
				: `${Math.round(ft2).toLocaleString('en-US')} ft²`;
	} else if (Number.isFinite(m2) && m2 > 0) {
		result.technicalSpace ??= `${Math.round(m2).toLocaleString('en-US')} m²`;
	}

	const certs = [
		...(site.field_certifications_compliance ?? []),
		...(site.field_certifications_sustainabil ?? [])
	]
		.map((item) => clean(item?.name ?? item ?? ''))
		.filter(Boolean)
		.map((name) => {
			const normalized = name.replace(/^SOC(\d)$/i, 'SOC $1').replace(/^PCI[- ]?DSS$/i, 'PCI-DSS');
			return normalized;
		});
	if (certs.length > 0)
		result.certifications = uniqueStrings([...(result.certifications ?? []), ...certs]);

	const security = (site.field_security_infrastructure_ ?? [])
		.map((item) => clean(item?.value ?? item ?? ''))
		.filter(Boolean);
	if (security.length > 0)
		result.security = uniqueStrings([...(result.security ?? []), ...security]);

	const description = clean(
		value(site, 'field_description_long') ?? value(site, 'field_intro_location') ?? ''
	);
	if (description.length >= 30) result.description ??= clipDescription(description);

	for (const item of Array.isArray(site.field_marketo_file_url)
		? site.field_marketo_file_url
		: []) {
		const raw = item?.value;
		if (typeof raw !== 'string' || !/^https?:\/\//i.test(raw)) continue;
		if (!/\.pdf(?:[?#]|$)/i.test(raw)) continue;
		if (!/fact|sheet|spec|brochure/i.test(raw)) continue;
		result.datasheet ??= raw;
	}
}

function extract(html, pageUrl, wanted = FIELDS) {
	const result = {};
	const jsonLd = [];
	for (const match of html.matchAll(
		/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
	)) {
		try {
			jsonLd.push(JSON.parse(match[1]));
		} catch {
			// A script that is not JSON-LD is ignored.
		}
	}
	inspectJsonLd(jsonLd, result);

	const isDigitalRealty = /digitalrealty\.com$/i.test(new URL(pageUrl).hostname);
	if (isDigitalRealty) extractDigitalRealty(html, result);
	const structuredCapacity = result.capacityMw;
	const structuredPue = result.pue;

	if (!result.description) {
		const meta =
			html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']+)["'][^>]*>/i) ??
			html.match(/<meta[^>]+content=["']([^"']+)["'][^>]*name=["']description["'][^>]*>/i) ??
			html.match(/<meta[^>]+property=["']og:description["'][^>]*content=["']([^"']+)["'][^>]*>/i);
		if (meta) {
			const description = clean(meta[1]);
			if (
				description.length >= 30 &&
				description.length <= 900 &&
				!/cookie|javascript|browser|enable\s+js/i.test(description)
			) {
				result.description = description;
			}
		}
	}

	const withoutScripts = html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
		.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
		.replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
		.replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, ' ')
		.replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, ' ')
		.replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, ' ');
	const text = clean(withoutScripts);

	const textCapacity = findCapacity(text);
	const textPue = findPue(text);
	if (isDigitalRealty) {
		result.capacityMw ??= textCapacity;
		result.pue ??= textPue;
	} else {
		if (
			structuredCapacity !== undefined &&
			textCapacity !== undefined &&
			structuredCapacity !== textCapacity
		) {
			delete result.capacityMw;
		} else {
			result.capacityMw ??= textCapacity;
		}
		if (structuredPue !== undefined && textPue !== undefined && structuredPue !== textPue) {
			delete result.pue;
		} else {
			result.pue ??= textPue;
		}
	}
	result.yearBuilt ??= findYear(text);
	result.tier ??= findTier(text);
	result.technicalSpace ??= findTechnicalSpace(text);
	result.lotSize ??= findLotSize(text);
	if (!result.certifications?.length) result.certifications = findCertifications(text);
	else
		result.certifications = uniqueStrings([...result.certifications, ...findCertifications(text)]);

	if (!result.datasheet) {
		for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
			const href = decode(match[1]).trim();
			const label = clean(match[2]);
			if (!href || /^(?:javascript:|mailto:|#)/i.test(href)) continue;
			let url;
			try {
				url = new URL(href, pageUrl).toString();
			} catch {
				continue;
			}
			if (!/^https?:\/\//i.test(url) || !/\.pdf(?:[?#]|$)/i.test(url)) continue;
			if (
				/datasheet|data[\s_-]?sheet|fact[\s_-]?sheet|property[\s_-]?fact|spec[\s_-]?sheet|technical[\s_-]?spec|brochure/i.test(
					label + ' ' + url
				)
			) {
				result.datasheet = url;
				break;
			}
		}
	}

	const output = {};
	for (const field of wanted) {
		const val = result[field];
		if (val === undefined) continue;
		if (Array.isArray(val)) {
			if (val.length > 0) output[field] = val;
		} else if (field === 'description') {
			if (typeof val === 'string' && val.length >= 30) output[field] = val;
		} else {
			output[field] = val;
		}
	}
	return output;
}

function extractText(text, wanted = FIELDS) {
	const normalized = String(text)
		.replace(/\s+/g, ' ')
		.replace(/\bTier\s+(?:I\s+){1,3}I\b/gi, (match) => `Tier ${match.replace(/[^I]/g, '')}`)
		.trim();
	let tier;
	const tiers = new Set();
	for (const match of normalized.matchAll(/\bTier\s*(IV|III|II|I)\b/gi)) {
		const after = normalized.slice(
			(match.index ?? 0) + match[0].length,
			(match.index ?? 0) + match[0].length + 55
		);
		if (
			/\b(?:carriers?|networks?|providers?|suppliers?|isps?|connectivity|backbone|telcos?|operators?|cloud|partners?|ecosystem|access|reach|peering|transit|wholesale)\b/i.test(
				after
			)
		) {
			continue;
		}
		const value = normalizeTier(match[0]);
		if (value) tiers.add(value);
	}
	if (tiers.size === 1) tier = [...tiers][0];
	const result = {
		capacityMw: findCapacity(normalized),
		pue: findPue(normalized),
		yearBuilt: findYear(normalized),
		tier,
		technicalSpace: findTechnicalSpace(normalized),
		lotSize: findLotSize(normalized),
		certifications: findCertifications(normalized)
	};
	const output = {};
	for (const field of wanted) {
		const value = result[field];
		if (value === undefined) continue;
		if (Array.isArray(value)) {
			if (value.length > 0) output[field] = value;
		} else if (field === 'technicalSpace' && !/\d/.test(String(value))) {
			continue;
		} else if (typeof value === 'number' && !Number.isFinite(value)) {
			continue;
		} else {
			output[field] = value;
		}
	}
	return output;
}

function facilityPage(url) {
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	if (!/^https?:$/.test(parsed.protocol)) return false;
	const segments = parsed.pathname.split('/').filter(Boolean);
	if (segments.length === 0) return false;
	if (segments.length === 1) {
		const only = segments[0].toLowerCase();
		if (
			/^(?:data-?cent(?:er|re)s?|locations?|colocation|services|data-center-locations|home|index\.html?)$/.test(
				only
			)
		) {
			return false;
		}
		if (/^[a-z]{2}(?:-[a-z]{2})?$/i.test(only)) return false;
	}
	if (
		/\/(?:news|blog|press|about|careers|contact|events|resources)(?:\/|$)/i.test(parsed.pathname)
	) {
		return false;
	}
	return true;
}

async function loadFacilities() {
	const files = (await readdir(DETAILS)).filter((name) => name.endsWith('.json')).sort();
	const byUrl = new Map();
	for (const file of files) {
		const list = JSON.parse(await readFile(new URL(file, DETAILS), 'utf8'));
		for (const facility of list) {
			if (facility.removed) continue;
			for (const claim of facility.website ?? []) {
				const url = claim.value;
				const entry = byUrl.get(url) ?? { ids: new Set(), facility };
				entry.ids.add(facility.id);
				byUrl.set(url, entry);
			}
		}
	}
	return byUrl;
}

async function curatedHosts() {
	const hosts = new Set();
	const folder = new URL('data/curated/', ROOT);
	for (const file of (await readdir(folder)).filter((name) => name.endsWith('.json'))) {
		const data = JSON.parse(await readFile(new URL(file, folder), 'utf8'));
		for (const entry of data.entries) {
			if (!entry.website) continue;
			try {
				hosts.add(new URL(entry.website).hostname.replace(/^www\./i, '').toLowerCase());
			} catch {
				// Ignore malformed curated websites; the schema checks new entries.
			}
		}
	}
	return hosts;
}

async function main() {
	const byUrl = await loadFacilities();
	const existing = existsSync(OUT) ? JSON.parse(await readFile(OUT, 'utf8')) : [];
	const previous = new Map();
	for (const entry of existing)
		if (!previous.has(entry.website)) previous.set(entry.website, entry);
	const curated = await curatedHosts();
	const hosts = new Set([...curated, ...EXTRA_HOSTS].filter((host) => !SKIP_HOSTS.has(host)));
	const discovered = new Set();
	const groups = new Map();
	const seenHost = new Map();
	let unique = 0;
	for (const [url, entry] of byUrl) {
		if (entry.ids.size !== 1) continue;
		let parsed;
		try {
			parsed = new URL(url);
		} catch {
			continue;
		}
		const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
		if (SKIP_HOSTS.has(host)) continue;
		if (onlyHost && host !== onlyHost.replace(/^www\./i, '').toLowerCase()) continue;
		if (hosts.has(host) || !onlyHost) {
			// Every unique facility page that belongs to a single site is a candidate; the
			// robots.txt check below decides whether the host allows this crawler.
			if (!hosts.has(host)) discovered.add(host);
		} else {
			continue;
		}
		if (!facilityPage(url)) continue;
		const base = force || rebuild ? undefined : previous.get(url);
		const missing =
			force || rebuild
				? FIELDS
				: FIELDS.filter(
						(field) =>
							base?.[field] === undefined &&
							(!entry.facility[field]?.length ||
								entry.facility[field].some(
									(claim) =>
										claim.accessed === TODAY && new URL(claim.source).hostname === parsed.hostname
								))
					);
		if (missing.length === 0 && base === undefined) continue;
		unique++;
		if (unique > limit) break;
		const item = { url, facility: entry.facility, missing, base };
		const list = groups.get(host) ?? [];
		list.push(item);
		groups.set(host, list);
		seenHost.set(host, (seenHost.get(host) ?? 0) + 1);
	}

	const targets = [...groups.values()].flat();
	console.log(
		`${targets.length} operator pages on ${groups.size} hosts ` +
			`(${discovered.size} beyond the curated/extra list) ` +
			`(${[...groups]
				.sort((a, b) => b[1].length - a[1].length)
				.slice(0, 8)
				.map(([h, l]) => `${h}:${l.length}`)
				.join(', ')})`
	);
	if (dryRun) return;

	await mkdir(CACHE, { recursive: true });
	const queue = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
	let nextHost = 0;
	let fetched = 0;
	let done = 0;
	let disallowed = 0;
	const entries = [];

	const fetchPage = async (item) => {
		const fetchUrl = new URL(item.url);
		fetchUrl.hash = '';
		const key = createHash('sha1').update(fetchUrl.toString()).digest('hex');
		const htmlPath = new URL(`${key}.html`, CACHE);
		const metaPath = new URL(`${key}.json`, CACHE);
		let meta;
		const cached = existsSync(metaPath) ? JSON.parse(await readFile(metaPath, 'utf8')) : undefined;
		const retryable =
			retryFailed &&
			cached &&
			!cached.ok &&
			(!cached.status || cached.status === 408 || cached.status === 429 || cached.status >= 500);
		if (!force && cached && !retryable) {
			meta = cached;
		} else {
			meta = { url: fetchUrl.toString(), fetched: TODAY, ok: false };
			try {
				let response;
				for (let attempt = 0; attempt < 3; attempt++) {
					response = await fetch(fetchUrl, {
						headers: {
							'user-agent': UA,
							accept: 'text/html,application/xhtml+xml',
							'accept-language': 'en'
						},
						redirect: 'follow',
						signal: AbortSignal.timeout(25000)
					});
					if (response.status !== 429 && response.status < 500) break;
					if (attempt < 2) {
						const after = Number(response.headers.get('retry-after'));
						const wait =
							Number.isFinite(after) && after > 0
								? Math.min(after, 10) * 1000
								: 1200 * (attempt + 1);
						await new Promise((resolve) => setTimeout(resolve, wait));
					}
				}
				meta.status = response.status;
				meta.finalUrl = response.url;
				meta.contentType = response.headers.get('content-type') ?? '';
				if (response.ok && /html|xhtml/i.test(meta.contentType)) {
					const html = await response.text();
					await writeFile(htmlPath, html);
					meta.ok = true;
					meta.length = html.length;
				}
			} catch (error) {
				meta.error = String(error?.name ?? error).slice(0, 80);
			}
			await writeFile(metaPath, JSON.stringify(meta));
			fetched++;
			if (fetched % 50 === 0) console.log(`fetched ${fetched} pages`);
			await new Promise((resolve) => setTimeout(resolve, 200));
		}
		if (!meta.ok || !existsSync(htmlPath)) return;
		const html = await readFile(htmlPath, 'utf8');
		const details = { ...item.base, ...extract(html, meta.finalUrl ?? item.url, item.missing) };
		if (Object.keys(details).length === 0) return;
		entries.push({
			website: item.url,
			source: meta.finalUrl ?? item.url,
			accessed: meta.fetched ?? TODAY,
			...details
		});
	};

	const processed = new Set();

	const worker = async () => {
		while (true) {
			const index = nextHost++;
			if (index >= queue.length) return;
			const [host, items] = queue[index];
			const robots = respectRobots
				? await robotsFor(`https://${host}`)
				: { disallowAll: false, rules: [] };
			for (const item of items) {
				processed.add(item.url);
				const parsed = new URL(item.url);
				if (robots.disallowAll || !allowedByRobots(robots.rules, parsed.pathname + parsed.search)) {
					disallowed++;
					done++;
					continue;
				}
				await fetchPage(item);
				done++;
				if (done % 100 === 0) console.log(`${done}/${targets.length} pages processed`);
			}
		}
	};
	await Promise.all(Array.from({ length: concurrency }, () => worker()));
	if (disallowed > 0) console.log(`${disallowed} pages skipped by robots.txt`);
	const seenEntries = new Set(entries.map((entry) => `${entry.website}|${entry.source}`));
	for (const entry of existing) {
		if (!byUrl.has(entry.website)) continue;
		const key = `${entry.website}|${entry.source}`;
		if (seenEntries.has(key)) continue;
		seenEntries.add(key);
		entries.push(entry);
	}

	if (prune) {
		// Keep only fields that the last pipeline run actually attached from this page.
		for (const entry of entries) {
			const target = byUrl.get(entry.website);
			if (!target || target.ids.size !== 1) {
				for (const field of FIELDS) delete entry[field];
				continue;
			}
			for (const field of FIELDS) {
				if (entry[field] === undefined) continue;
				const claims = target.facility[field] ?? [];
				if (
					!claims.some((claim) => claim.source === entry.source || claim.source === entry.website)
				) {
					delete entry[field];
				}
			}
		}
		for (let index = entries.length - 1; index >= 0; index--) {
			const entry = entries[index];
			if (!FIELDS.some((field) => entry[field] !== undefined)) entries.splice(index, 1);
		}
	}

	entries.sort((a, b) => a.website.localeCompare(b.website));
	const counts = {};
	for (const entry of entries) {
		for (const field of FIELDS) {
			if (entry[field] !== undefined) counts[field] = (counts[field] ?? 0) + 1;
		}
	}
	await writeFile(OUT, `${JSON.stringify(entries, null, '\t')}\n`);
	console.log(
		`${entries.length} operator pages with facts; ` +
			FIELDS.map((field) => `${field}:${counts[field] ?? 0}`).join(', ')
	);
}

if (import.meta.url === `file://${process.argv[1]}`) {
	await main();
}

export {
	allowedByRobots,
	extract,
	extractText,
	findCapacity,
	findCertifications,
	findLotSize,
	findPue,
	findTier,
	findYear,
	findTechnicalSpace,
	parseRobots
};
