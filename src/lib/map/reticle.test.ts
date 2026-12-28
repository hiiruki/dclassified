import { describe, expect, it } from 'vitest';
import { bracketDepth } from './reticle.ts';

describe('bracketDepth', () => {
	it('leaves room for the ring around the marker of a small building', () => {
		expect(bracketDepth(10, 62, 1350)).toBe(30);
	});

	it('is as far below as the ground there is drawn', () => {
		expect(bracketDepth(200, 0, 1350)).toBe(200);
		// A tilted view flattens the ground, and draws the near half larger than the far half.
		const near = bracketDepth(200, 62, 1350);
		expect(near).toBeGreaterThan(200 * Math.cos((62 * Math.PI) / 180));
		expect(near).toBeLessThan(200);
	});
});
