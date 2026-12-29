import { expect, test } from 'vitest';
import { createFrameGovernor, isSoftwareRenderer, MAX_QUALITY } from './quality.ts';

function feed(
	governor: ReturnType<typeof createFrameGovernor>,
	start: number,
	ms: number,
	step: number
) {
	let now = start;
	for (let end = start + ms; now < end; now += step) governor.sample(now);
	return now;
}

test('sustained slow frames step down in order and stop at the last step', () => {
	const steps: [number, string][] = [];
	const governor = createFrameGovernor({
		onLevel: (level, direction) => steps.push([level, direction])
	});
	const end = feed(governor, 0, 5000, 30);
	expect(steps).toEqual([
		[1, 'down'],
		[2, 'down'],
		[3, 'down'],
		[4, 'down']
	]);
	expect(governor.level()).toBe(MAX_QUALITY);
	// More slow frames do not go past the last step.
	feed(governor, end + 100, 3000, 30);
	expect(governor.level()).toBe(MAX_QUALITY);
});

test('headroom steps back up only after sustained good frames', () => {
	const steps: [number, string][] = [];
	const governor = createFrameGovernor({
		onLevel: (level, direction) => steps.push([level, direction])
	});
	let now = feed(governor, 0, 3000, 30);
	expect(governor.level()).toBeGreaterThan(0);
	const level = governor.level();
	// A short good burst does not change the level.
	now = feed(governor, now + 300, 2000, 10);
	expect(governor.level()).toBe(level);
	now = feed(governor, now + 300, 5500, 10);
	expect(governor.level()).toBe(level - 1);
	expect(steps.at(-1)).toEqual([level - 1, 'up']);
	expect(now).toBeGreaterThan(0);
});

test('idle gaps and manual mode do not step, while FPS still reports', () => {
	const levels: number[] = [];
	const fps: (number | null)[] = [];
	const governor = createFrameGovernor({
		auto: false,
		onLevel: (level) => levels.push(level),
		onFps: (value) => fps.push(value)
	});
	feed(governor, 0, 3000, 30);
	expect(levels).toEqual([]);
	expect(governor.level()).toBe(0);
	expect(fps.some((value) => value !== null && value > 20)).toBe(true);
	governor.idle();
	expect(fps.at(-1)).toBeNull();
	governor.reset();
	expect(levels).toEqual([0]);
});

test('software rasterisers are recognised and do not count as slow hardware', () => {
	const swiftshader = {
		getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
		getParameter: () => 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)))',
		RENDERER: 1
	} as unknown as WebGL2RenderingContext;
	const gpu = {
		getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
		getParameter: () => 'ANGLE (Apple, Apple M2, OpenGL 4.1)',
		RENDERER: 1
	} as unknown as WebGL2RenderingContext;
	expect(isSoftwareRenderer(swiftshader)).toBe(true);
	expect(isSoftwareRenderer(gpu)).toBe(false);
});
