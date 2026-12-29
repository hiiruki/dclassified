export const SECURITY_GROUPS = [
	'Access control',
	'Surveillance',
	'Staffing',
	'Perimeter',
	'Fire suppression',
	'Resilience'
] as const;

export type SecurityGroup = (typeof SECURITY_GROUPS)[number] | 'Other';

const RULES: [SecurityGroup, RegExp][] = [
	[
		'Access control',
		/\b(access|keycard|key card|biometric|mantrap|badge|turnstile|intercom|escort|sign[- ]?in)\b/i
	],
	['Surveillance', /\b(cctv|camera|surveillance|monitor|recording|motion)\b/i],
	['Staffing', /\b(staff|guard|security officer|personnel|24\/7|on-site|onsite|patrol)\b/i],
	[
		'Perimeter',
		/\b(perimeter|fence|barrier|bollard|gate|vehicle|parking barrier|wall|controlled)\b/i
	],
	['Fire suppression', /\b(fire|sprinkler|suppression|smoke|vesda|extinguish|foam|gas)\b/i],
	[
		'Resilience',
		/\b(resilien|backup|redundan|generator|ups|battery|power|earthquake|flood|hurricane|seismic|dr)\b/i
	]
];

export function securityGroup(item: string): SecurityGroup {
	for (const [group, pattern] of RULES) if (pattern.test(item)) return group;
	return 'Other';
}

/** Group free-text security facts without dropping or rewriting any of them. */
export function groupSecurity(items: string[]): { group: SecurityGroup; items: string[] }[] {
	const groups = new Map<SecurityGroup, string[]>();
	const seen = new Set<string>();
	for (const raw of items) {
		const item = raw.trim();
		if (!item || seen.has(item)) continue;
		seen.add(item);
		const group = securityGroup(item);
		const list = groups.get(group);
		if (list) list.push(item);
		else groups.set(group, [item]);
	}
	const order: SecurityGroup[] = [...SECURITY_GROUPS, 'Other'];
	return order
		.filter((group) => groups.has(group))
		.map((group) => ({ group, items: groups.get(group) as string[] }));
}
