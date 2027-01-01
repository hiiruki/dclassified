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
	'colt data centre services': 'colt-technologies',
	'colt technology services': 'colt-technologies',
	'chorus new zealand': 'chorus-nz',
	edgecore: 'edgecore-internet-real-estate',
	delska: 'delska-deac-european-data-center-operator',
	'delska lithuania': 'delska-deac-european-data-center-operator',
	'st telemedia': 'sttelemedia-global-data-centres',
	'st telemedia global data centres stt gdc': 'sttelemedia-global-data-centres',
	'stt gdc': 'sttelemedia-global-data-centres',
	'stt gdc india': 'sttelemedia-global-data-centres',
	sttgdc: 'sttelemedia-global-data-centres',
	'vodacom business': 'vodacom-mocambique',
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
	gdms: 'global-digital-management-solutions-gdms',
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
	'wnet global network': 'wnet-telecom',
	'stt gdc philippines': 'baxtel-st-telemedia-global-data-centres-stt-gdc',
	'teknotel telekom': 'teknotel-telekomunikasyon-a-s',
	'faculty of computer science and engineering ss cyril and methodius university in skopje':
		'baxtel-ss-cyril-and-methodius-university-in-skopje'
};

const keyOf = (name: string) => nameWithoutLegalForm(tidy(name));
const initials = (parts: string[]) => parts.map((part) => part[0]).join('');

/** 0: same name, 1: same brand words, 2: one brand contained in the other or an acronym. */
function score(operator: { full: string[]; core: string[] }, entry: Candidate): number | null {
	if (operator.full.join(' ') === entry.full.join(' ')) return 0;
	const [a, b] = [operator.core, entry.core];
	if (a.length === 0 || b.length === 0) return null;
	if (a.join(' ') === b.join(' ')) return 1;
	if (a.join('').length >= 3 && a.join('') === b.join('')) return 1;
	const [small, big] = a.length <= b.length ? [a, b] : [b, a];
	if (hasAll(small, big) && big.length - small.length <= 2) {
		// A one-word brand only counts at the front of the longer name: NTT for NTT Global, not
		// Internet for an operator whose name merely contains the word.
		if (small.length !== 1 || small[0] === big[0]) return 2;
	}
	if (a.length >= 3 && b.length === 1 && initials(a) === b[0]) return 2;
	if (b.length >= 3 && a.length === 1 && initials(b) === a[0]) return 2;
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
	const logos: Logos = {};
	for (const operator of operators) {
		let best: { entry: Candidate; rank: number } | null = null;
		for (const name of [operator]) {
			const own = { full: words(keyOf(name)), core: coreWords(tidy(name)) };
			if (own.full.length === 0) continue;
			for (const entry of entries) {
				const rank = score(own, entry);
				if (rank === null) continue;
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
		const chosen = best?.entry.entry ?? byKey.get(ALIASES[keyOf(operator)] ?? '');
		if (chosen) logos[operator] = { path: chosen.path, source: chosen.page };
	}
	return logos;
}
