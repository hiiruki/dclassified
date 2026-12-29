import { expect, test } from 'vitest';
import { groupSecurity, securityGroup } from './security.ts';

test('known security facts are grouped without dropping any text', () => {
	expect(securityGroup('CCTV')).toBe('Surveillance');
	expect(securityGroup('Staff: Yes, 24/7')).toBe('Staffing');
	expect(securityGroup('Biometric access')).toBe('Access control');
	expect(securityGroup('Fire suppression: FM-200')).toBe('Fire suppression');
	expect(securityGroup('Diesel generator')).toBe('Resilience');
	expect(securityGroup('Roof hatch')).toBe('Other');
	const items = ['CCTV', 'CCTV', 'Staff: 24/7', 'Biometric access', 'Roof hatch'];
	expect(groupSecurity(items)).toEqual([
		{ group: 'Access control', items: ['Biometric access'] },
		{ group: 'Surveillance', items: ['CCTV'] },
		{ group: 'Staffing', items: ['Staff: 24/7'] },
		{ group: 'Other', items: ['Roof hatch'] }
	]);
});
