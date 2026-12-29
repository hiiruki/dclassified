/**
 * Single-key shortcuts can get in the way of speech input, so they can be turned off (WCAG 2.1.4).
 * Kept in this browser only.
 */
const SINGLE_KEYS = 'single-keys';
const PERFORMANCE_MODE = 'performance-mode';

/** Where the browser blocks storage and throws, the choice lasts as long as the page. */
let chosen: boolean | undefined;

export function usesSingleKeys(): boolean {
	if (chosen !== undefined) return chosen;
	try {
		return localStorage.getItem(SINGLE_KEYS) !== 'off';
	} catch {
		return true;
	}
}

export function useSingleKeys(on: boolean): void {
	chosen = on;
	try {
		if (on) localStorage.removeItem(SINGLE_KEYS);
		else localStorage.setItem(SINGLE_KEYS, 'off');
	} catch {
		// `chosen` has it.
	}
}

let performanceChosen: boolean | undefined;

export function usesPerformanceMode(): boolean {
	if (performanceChosen !== undefined) return performanceChosen;
	try {
		return localStorage.getItem(PERFORMANCE_MODE) === 'on';
	} catch {
		return false;
	}
}

export function usePerformanceMode(on: boolean): void {
	performanceChosen = on;
	try {
		if (on) localStorage.setItem(PERFORMANCE_MODE, 'on');
		else localStorage.removeItem(PERFORMANCE_MODE);
	} catch {
		// `performanceChosen` has it.
	}
}
