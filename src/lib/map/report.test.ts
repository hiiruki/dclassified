import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createReport } from './report.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it('sends at once, at most every 100 ms, and what holds in the end', () => {
	let value = 0;
	const sent: number[] = [];
	const report = createReport(() => sent.push(value));
	report();
	expect(sent).toEqual([0]);
	// A second of frames.
	for (let frame = 1; frame <= 60; frame++) {
		vi.advanceTimersByTime(1000 / 60);
		value = frame;
		report();
	}
	expect(sent.length).toBeLessThanOrEqual(11);
	expect(sent.length).toBeGreaterThanOrEqual(9);
	vi.advanceTimersByTime(200);
	expect(sent.at(-1)).toBe(60);
	const { length } = sent;
	vi.advanceTimersByTime(1000);
	expect(sent).toHaveLength(length);
});
