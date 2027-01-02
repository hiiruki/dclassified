import type { LogoFile, Logos } from '../src/lib/data/schema.ts';
import { coreWords, nameWithoutLegalForm, words } from './identity.ts';

interface Candidate {
	entry: LogoFile['entries'][number];
	full: string[];
	core: string[];
}

const hasAll = (small: string[], big: string[]) => {
	const set = new Set(big);
	return small.length > 0 && small.every((word) => set.has(word));
};

/** `S.p.A.` and `S.r.l.` write the dots as word breaks; join them so the legal form is recognised. */
const tidy = (name: string) => name.replace(/\b([\p{L}])\.(?=[\p{L}]\.)/gu, '$1');

/** Brand names the dataset spells differently from a provider entry, as provider keys. */
const ALIASES: Record<string, string> = {
	'amazon web services': 'amazon-aws',
	'quality technology services': 'qts-data-centers',
	'stt gdc': 'sttelemedia-global-data-centres',
	'stt gdc india': 'sttelemedia-global-data-centres',
	sttgdc: 'sttelemedia-global-data-centres',
	'aire networks del mediterraneo slu': 'aire',
	axtel: 'baxtel-axtel-s-a-b-de-c-v',
	'baehost web hosting cloud': 'baehost',
	'buckeye telesystem': 'telesystem',
	'business connexion bcx': 'bcx',
	'corporacion nacional de telecomunicaciones cnt ep': 'cnt-ep',
	cra: 'ceske-radiokomunikace',
	'data horizon americas dhamericas': 'dhamericas',
	datacentreplus: 'baxtel-dcp-datacentreplus',
	'dorabase veri merkezi hizmetleri': 'dorabase',
	'dynaworx by domain web services': 'dynaworx',
	'fct fccn': 'fccn',
	'fireline network solutions': 'fireline-broadband',
	'fireline network solutions dba fireline broadband': 'fireline-broadband',
	'global gate servicos de internet ltda': 'global-gate-official',
	'grnet εδυτε': 'greek-research-and-technology-network-grnet',
	'grupo sys4net sl': 'baxtel-sys4net',
	'grya data': 'pt-grya-data-indonesia-official',
	idcフロンティア: 'idc-frontier',
	'isofusion colocation northwest': 'colocation-northwest',
	'jsc timeweb': 'timeweb-co-ltd',
	'kocsistem bilgi ve iletisim hizmetleri': 'baxtel-kocsistem',
	ldex: 'ldex-an-iomart-company',
	'leibniz rechenzentrum lrz der bayerischen akademie der wissenschaften':
		'baxtel-leibniz-rechenzentrum',
	'lightboard built on light': 'baxtel-lightboard',
	'namex rome internet exchange point': 'namex',
	nttトコモヒシネス: 'ntt-docomo-bussiness',
	ntt東日本: 'baxtel-ntt',
	ntt西日本: 'baxtel-ntt',
	'odata an aligned data centers company': 'odata',
	'orbit telekom': 'orbit-telekom-sanayi-ve-ticaret-limited-sirketi-official',
	ptcl: 'pakistan-telecommunication-company-limited-ptcl',
	'cellnex netherlands': 'baxtel-cellnex-telecom',
	'kt idc': 'kt-cloud-data-centers',
	'ishan netsol': 'baxtel-ishan-technologies',
	'ishan netsol pvt': 'baxtel-ishan-technologies',
	'stt gdc philippines': 'baxtel-st-telemedia-global-data-centres-stt-gdc',
	'teknotel telekom': 'teknotel-telekomunikasyon-a-s',
	apjii: 'asosiasi-penyelenggara-jasa-internet-indonesia-official',
	'busajm mariana rack digital': 'rack-digital',
	'china telecom americas': 'china-telecom',
	'china telecom global': 'china-telecom',
	'data cloud technology doo': 'baxtel-data-cloud-technology',
	'data cloud technology dct': 'baxtel-data-cloud-technology',
	'data world': 'data-world-pvt-ltd',
	'datacenter united dcstar': 'baxtel-datacenter-united-dc-united',
	'digital edge indonesia': 'digital-edge-dc',
	edf: 'baxtel-electricite-de-france-edf',
	'epic malta': 'epic-ltd',
	'frings informatic solutions': 'baxtel-fis',
	iij: 'baxtel-internet-initiative-japan-iij',
	'internet global network': 'baxtel-ign',
	'link datacenter ldc': 'link-datacenter',
	'national telecom': 'baxtel-national-telecom-public-company-limited-nt',
	'open dc sdn bhd': 'open-dc',
	'premier dc': 'baxtel-premier-dc-veri-merkezi',
	'pro data center prodc': 'pro-data-center',
	'stack infrastructre': 'stack-infrastructure',
	'titan dc': 'titan-datacenters-france-titan-dc',
	viva: 'viva-armenia-cjsc',
	moratelindo: 'morarepublic-official',
	proximus: 'belgacom-official',
	'tanzania telecommunications ttcl': 'tanzania-telecommunication-company-ltd-ttcl-datacentermap',
	'telemach doo': 'telemach-slovenija',
	'telenet lv': 'baxtel-telenet-latvia',
	中国电信: 'china-telecom',
	中国移动通信集团湖南有限公司: 'china-mobile-international-ltd',
	中国联通: 'china-unicom',
	中華電信: 'baxtel-chunghwa-telecom',
	'botswana fibre networks': 'bofinet-official',
	'connect data centers': 'connect-data-centers-by-oppidan-datacentermap',
	doverdc: 'dover-datacentermap',
	fpt: 'fpt-telecom',
	gdms: 'global-digital-management-solutions-gdms',
	kolodc: 'kolo-dc',
	'zain bahrain': 'zain-group',
	'cyber data center': 'cyber-data-centre',
	'the globe building': 'baxtel-globe-building',
	'top systems': 'top-systems-data-centers',
	'volt data centers': 'volt-data-center',
	'pt dwi tunggal putra gsd division': 'dtp-official',
	株式会社アット東京: 'at-tokyo-corporation-official',
	'centre de calcul de l institut national de physique nucleaire et de physique des particules':
		'centre-de-calcul-de-l-institut-national-de-physique-nucla-ai-official',
	'heartland business system': 'baxtel-heartland-business-systems',
	'itd network': 'itd-networks',
	'mountain west technology network': 'mountain-west-technology-networks',
	// Telin's legal name; by its words alone it would take the neuCentrIX mark of its parent.
	'telekomunikasi indonesia': 'telin',
	'faculty of computer science and engineering ss cyril and methodius university in skopje':
		'baxtel-ss-cyril-and-methodius-university-in-skopje'
};

/** Words many companies use. Two names that share only these are not one brand. */
const COMMON = new Set(
	`a advanced advantage alliance alpha alta american and asia atlantic australian bangladesh blue bridge
	business cable canada capital central chile china city cloud co company computer connect core critical cyber
	d de digital e edge electric elite energy engineering epic evolution express fiber first focus for
	future galaxy gateway global globe green grid harbor health hosting industrial information infrastructure
	innovation integrated interconnect international internet it link main media mega metro mobile national net
	network networks neutral new next north nova o of one online open pacific partners penguin phoenix
	polaris power premier prime private pro public pvt quantum rack real red s secure server
	service services sierra sky smart solutions south st stream sun systems tech technologies technology
	telecom telecommunications telekom titan top trust trusted uk united university us viva volt west win
	wire world`.split(/\s+/)
);

/** Names that share a real brand word but belong to another company, as `operator key|logo key`. */
const MISTAKEN = new Set([
	'carrier connect data solutions|carrier-colo',
	'cloudata|cloudata-indonesia-pt-official',
	'datacenter dts|dts-communication-technologies-corporation-linked',
	'dataspace partners|dataspace',
	'dataspace psa|dataspace',
	'dataspace pvt|dataspace',
	'dc host|baxtel-host-al',
	'fibernet telecom|fibernet',
	'gds services|global-data-services-gds-sarl',
	'gigastream toyama|gigastream-plc',
	'hewlett packard enterprise hpe|baxtel-hewlett-packard',
	'ict|ict-canada-official',
	'ict|ict-nwt-s-r-o-linked',
	'ihost|ihost-al-official',
	'ihost|ihost-chile',
	'indiana data center|indiana-university-wikidata',
	'ith|ith-center-datacentermap',
	'k2 atmitec sro|k2-data-centres',
	'lighthouse sustainability|baxtel-lighthouse-data-centers',
	'matrix data center|baxtel-matrix-nap-info',
	'maxnet pl|maxnet-llc',
	'meta mining alpha|meta-inc',
	'nano|baxtel-nano-it',
	'nuvu real estate|nuvu-co-datacentermap',
	'pace dc|baxtel-pace-ai-infrastructure',
	'regioit synaix|regioit-linked',
	'rt software hosting|rt-dc-official',
	'sc|sc-zeus-data-center',
	'sirius technology|sirius',
	'spectrum|spectrum-softtech-solutions-p-ltd-linked',
	'swift|swift-networks-limited-official',
	'teledata|teledata-mozambique',
	'telenet|baxtel-telenet-latvia',
	'telenet lv|telenet-group-nv-datacentermap',
	'telkom|telkom-kenya',
	'tis dialog|tis-data-centers',
	'viettel|viettel-cambodia-pte-ltd-peeringdb',
	'university of oxford|baxtel-exeter-college-university-of-oxford',
	'university of southampton|university-of-southampton-science-park',
	'xnet information systems|xnet-linked'
]);

const keyOf = (name: string) => nameWithoutLegalForm(tidy(name));

/** 0: same name, 1: same brand words, 2: one brand contained in the other. */
function score(operator: { full: string[]; core: string[] }, entry: Candidate): number | null {
	if (operator.full.join(' ') === entry.full.join(' ')) return 0;
	const [a, b] = [operator.core, entry.core];
	const [small, big] = a.length <= b.length ? [a, b] : [b, a];
	if (!small.some((word) => !COMMON.has(word))) return null;
	if (a.join(' ') === b.join(' ')) return 1;
	if (a.join('').length >= 3 && a.join('') === b.join('')) return 1;
	if (hasAll(small, big) && big.length - small.length <= 2) {
		// A one-word brand only counts at the front of the longer name: NTT for NTT Global, not
		// Internet for an operator whose name merely contains the word.
		if (small.length !== 1 || small[0] === big[0]) return 2;
	}
	return null;
}

/**
 * Ties a directory's provider logos to the operators the site shows. Names are compared after
 * legal forms, so "Equinix, Inc." and "Equinix" are one operator, while a common word in two
 * unrelated names does not make them one.
 */
export function matchLogos(operators: string[], file: LogoFile | null): Logos {
	if (!file) return {};
	const entries: Candidate[] = file.entries.flatMap((entry) => {
		const names = [entry.name];
		const bracket = entry.name.indexOf(' (');
		if (bracket > 0) names.push(entry.name.slice(0, bracket));
		return names.map((name) => ({
			entry,
			full: words(keyOf(name)),
			core: coreWords(tidy(name))
		}));
	});
	const byKey = new Map(file.entries.map((entry) => [entry.key, entry]));
	const byName = new Map(file.entries.map((entry) => [entry.name, entry]));
	const logos: Logos = {};
	for (const operator of operators) {
		let best: { entry: Candidate; rank: number } | null = null;
		for (const name of [operator]) {
			const own = { full: words(keyOf(name)), core: coreWords(tidy(name)) };
			if (own.full.length === 0) continue;
			for (const entry of entries) {
				const rank = score(own, entry);
				if (rank === null || MISTAKEN.has(`${keyOf(operator)}|${entry.entry.key}`)) continue;
				if (
					!best ||
					rank < best.rank ||
					(rank === best.rank &&
						(entry.core.length > best.entry.core.length ||
							(entry.core.length === best.entry.core.length &&
								entry.entry.key < best.entry.entry.key)))
				) {
					best = { entry, rank };
				}
			}
		}
		const chosen =
			byKey.get(ALIASES[keyOf(operator)] ?? '') ?? byName.get(operator) ?? best?.entry.entry;
		if (chosen) logos[operator] = { path: chosen.path, source: chosen.page };
	}
	return logos;
}
